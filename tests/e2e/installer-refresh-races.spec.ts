import {test,expect} from '@playwright/test';
import {mockSignalPortal,signalFixture,signalId} from './signal-fixtures';

// Keep synthetic API interceptions deterministic; the real offline-worker case runs separately.
test.use({serviceWorkers:'block'});

test('a stale foreground read cannot restore customer data after a write returns unauthorized',async({page})=>{
  const {data}=await mockSignalPortal(page,'approved','en');
  let hold=false,started=false,release=()=>{};
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/installer/portal**',async route=>{
    if(route.request().method()==='POST')return route.fulfill({status:401,json:{error:'verified_account_required'}});
    if(!hold)return route.fallback();
    const snapshot=structuredClone(data);started=true;
    await pending;
    return route.fulfill({json:snapshot});
  });
  await page.goto('/installers/app?lang=en');
  await expect(page.getByRole('switch',{name:'Accepting enquiries'})).toBeVisible();
  hold=true;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect.poll(()=>started).toBe(true);
  await page.getByRole('switch',{name:'Accepting enquiries'}).click();
  await expect(page.getByLabel('Email', {exact:true})).toBeVisible();
  const completed=page.waitForResponse(response=>response.request().method()==='GET'&&response.url().includes('/api/installer/portal'));
  release();
  await (await completed).finished();
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  await expect(page.getByLabel('Email',{exact:true})).toBeVisible();
  await expect(page.locator('.rows .row')).toHaveCount(0);
});

test('a failed older-page request cannot replace a newer search during refresh',async({page})=>{
  const data=signalFixture('approved','en');
  data.deliveries=data.deliveries.filter(item=>!item.outcome&&!item.withdrawn);
  const info={ids:data.deliveries.map(item=>item.id),nextCursor:signalId(50),counts:{waiting:102,active:0,closed:0},tab:'waiting',query:''};
  const reads:{method:string;query?:string}[]=[];
  let pageStarted=false,release=()=>{};
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/installer/portal**',async route=>{
    reads.push({method:'GET'});
    if(new URL(route.request().url()).searchParams.has('cursor')){
      pageStarted=true;await pending;return route.abort('failed');
    }
    return route.fulfill({json:{...data,deliveryPage:info}});
  });
  await page.route('**/api/installer/inbox',route=>{
    const query=route.request().postDataJSON().query;
    reads.push({method:'POST',query});
    return route.fulfill({json:{...data,deliveries:[data.deliveries[0]],deliveryPage:{...info,ids:[data.deliveries[0].id],nextCursor:null,query}}});
  });
  await page.goto('/installers/app?lang=en');
  await page.getByRole('button',{name:'Next enquiries',exact:true}).click();
  await expect.poll(()=>pageStarted).toBe(true);
  await page.getByRole('searchbox').fill('Arun');
  await expect.poll(()=>reads.at(-1)).toEqual({method:'POST',query:'Arun'});
  await expect(page.locator('.rows')).toContainText('Arun');
  const failed=page.waitForEvent('requestfailed',request=>new URL(request.url()).searchParams.has('cursor'));
  release();await failed;
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const before=reads.length;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect.poll(()=>reads.length).toBe(before+1);
  expect(reads.at(-1)).toEqual({method:'POST',query:'Arun'});
  await expect(page.getByRole('searchbox')).toHaveValue('Arun');
  await expect(page.locator('.rows')).toContainText('Arun');
});
