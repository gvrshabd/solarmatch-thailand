import {expect,test} from '@playwright/test';
import {mockSignalPortal,signalId} from './signal-fixtures';

// Keep synthetic API interceptions deterministic; the real offline-worker case runs separately.
test.use({serviceWorkers:'block'});

for(const kind of ['quote','visit'] as const)test(`a refreshed ${kind} draft keeps its original workflow revision`,async({page})=>{
  const {data}=await mockSignalPortal(page,'approved','en');
  const delivery=data.deliveries.find(item=>item.id===signalId(30))!;
  delivery.workflowRevision=0;
  delivery.siteVisitAt='2026-12-14T03:00:00.000Z';
  const writes:{revision:number;quoteAmountThb?:number;siteVisitAt?:string}[]=[];
  await page.route('**/api/installer/portal**',route=>{
    if(route.request().method()!=='POST')return route.fallback();
    const body=route.request().postDataJSON();
    expect(body.action).toBe('report-outcome');
    writes.push(body);
    if(body.revision!==delivery.workflowRevision)return route.fulfill({status:409,json:{error:'workflow_changed'}});
    if(kind==='quote')delivery.quoteAmountThb=body.quoteAmountThb;
    else delivery.siteVisitAt=body.siteVisitAt;
    delivery.workflowRevision=(delivery.workflowRevision??0)+1;
    return route.fulfill({json:{ok:true}});
  });
  await page.goto(`/installers/app/enquiry/${delivery.id}?lang=en&tab=active`);
  const open=()=>page.getByRole('button',{name:kind==='quote'?'Quote sent':'Change visit time',exact:true}).click();
  await open();
  const input=page.getByLabel(kind==='quote'?'Quote amount (฿, optional)':'Another date',{exact:true});
  const draft=kind==='quote'?'123456':'2026-12-15';
  await input.fill(draft);
  delivery.workflowRevision=1;
  delivery.quoteAmountThb=222222;
  delivery.siteVisitAt='2026-12-16T03:00:00.000Z';
  delivery.homeownerName='New synthetic revision';
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('heading',{level:1})).toHaveText('New synthetic revision');
  await expect(input).toHaveValue(draft);
  const save=()=>page.getByRole('button',{name:kind==='quote'?'Save quote':'Save visit',exact:true}).click();
  await save();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0].revision).toBe(0);
  expect(delivery.quoteAmountThb).toBe(222222);
  expect(delivery.siteVisitAt).toBe('2026-12-16T03:00:00.000Z');
  await expect(input).toHaveValue(draft);
  await expect(page.locator('.ns-error')).toContainText('This enquiry changed');
  await save();
  await expect.poll(()=>writes.length).toBe(2);
  expect(writes[1].revision).toBe(0);
  // Explicitly abandon the old draft before starting from the latest server state.
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await open();
  await expect(input).toHaveValue(kind==='quote'?'222222':'2026-12-16');
  await save();
  await expect.poll(()=>writes.length).toBe(3);
  expect(writes[2].revision).toBe(1);
});

// Like the server, add one to the revision for every accepted call log, stage change or Undo, and
// reject a stale revision. The installer's own call must not make their kept draft look stale, and
// a visit form left open and untouched through their Undo must not keep the revision it opened with.
const ownWriteCases=[
  {kind:'quote',undo:false,typed:'before'},{kind:'quote',undo:true,typed:'before'},
  {kind:'visit',undo:false,typed:'before'},{kind:'visit',undo:true,typed:'before'},{kind:'visit',undo:true,typed:'after'},
] as const;
for(const {kind,undo,typed} of ownWriteCases)test(`a ${kind} ${typed==='before'?'draft':'chosen after Undo'} still saves after the installer's own call${undo&&typed==='before'?' and Undo':''}`,async({page})=>{
  const {data}=await mockSignalPortal(page,'approved','en');
  const delivery=data.deliveries.find(item=>item.id===signalId(kind==='quote'?30:33))!;
  delivery.workflowRevision=4;
  const writes:{action:string;revision?:number;status:number}[]=[];
  await page.addInitScript(()=>document.addEventListener('click',event=>{
    if((event.target as Element).closest('a[href^="tel:"]'))event.preventDefault();
  }));
  await page.route('**/api/installer/portal**',route=>{
    if(route.request().method()!=='POST')return route.fallback();
    const body=route.request().postDataJSON();
    const accept=(json:object)=>{writes.push({action:body.action,revision:body.revision,status:200});delivery.workflowRevision=(delivery.workflowRevision??0)+1;return route.fulfill({json});};
    if(body.action==='undo-activity')return accept({ok:true});
    if(body.revision!==delivery.workflowRevision){
      writes.push({action:body.action,revision:body.revision,status:409});
      return route.fulfill({status:409,json:{error:'workflow_changed'}});
    }
    if(body.action==='report-outcome')delivery.outcome=body.outcome;
    return accept({ok:true,undoId:'00000000-0000-4000-8000-000000000999',undoExpiresAt:new Date(Date.now()+6000).toISOString(),undoWindowMs:6000});
  });
  await page.goto(`/installers/app/enquiry/${delivery.id}?lang=en&tab=active`);
  const card=page.getByRole('region',{name:'Next step'});
  const amount=card.getByLabel('Quote amount (฿, optional)',{exact:true});
  if(kind==='quote'){
    await card.getByRole('button',{name:'Quote sent',exact:true}).click();
    await amount.fill('123456');
  }else if(typed==='before'){
    await card.getByRole('radio').last().check();
    await card.getByLabel('Time in Thailand').selectOption('14:30');
  }
  await page.locator('.ns-dock a[href^="tel:"]').click();
  await card.getByRole('button',{name:'Spoke with them'}).click();
  await expect.poll(()=>writes.map(write=>write.action)).toEqual(['log-activity']);
  if(undo){
    await page.locator('.ns-toast').getByRole('button',{name:'Undo',exact:true}).click();
    await expect.poll(()=>writes.map(write=>write.action)).toEqual(['log-activity','undo-activity']);
  }
  if(kind==='quote'){
    await card.getByRole('button',{name:'Quote sent',exact:true}).click();
    await expect(amount).toHaveValue('123456');
    await card.getByRole('button',{name:'Save quote',exact:true}).click();
  }else{
    if(typed==='after'){
      await expect(card.getByLabel('Time in Thailand')).toBeVisible();
      await card.getByRole('radio').last().check();
      await card.getByLabel('Time in Thailand').selectOption('14:30');
    }
    await expect(card.getByLabel('Time in Thailand')).toHaveValue('14:30');
    await card.getByRole('button',{name:'Save visit',exact:true}).click();
  }
  await expect.poll(()=>writes.at(-1)?.action).toBe('report-outcome');
  expect(writes.at(-1)).toEqual({action:'report-outcome',revision:undo?6:5,status:200});
  await expect(page.locator('.ns-error')).toHaveCount(0);
});
