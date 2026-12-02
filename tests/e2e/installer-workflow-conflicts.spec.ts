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
