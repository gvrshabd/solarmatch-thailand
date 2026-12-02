import {test,expect} from '@playwright/test';
import {signalFixture,signalId} from './signal-fixtures';

// Keep synthetic API interceptions deterministic; the real offline-worker case runs separately.
test.use({serviceWorkers:'block'});

for(const en of [false,true])test(`reaches another inbox page and searches privately (${en?'English':'Thai'})`,async({page})=>{
  const data=signalFixture('approved',en?'en':'th');
  data.deliveries=data.deliveries.filter(item=>!item.outcome&&!item.withdrawn);
  const older={...data.deliveries[0],id:signalId(900),reference:'SM-OLDER-900',homeownerName:en?'Older synthetic enquiry':'คำขอทดสอบเก่า'};
  const counts={waiting:102,active:0,closed:0};
  let searched='';
  await page.route('**/api/installer/portal**',route=>{
    const cursor=new URL(route.request().url()).searchParams.get('cursor');
    const deliveries=cursor?[older]:data.deliveries;
    return route.fulfill({json:{...data,deliveries,deliveryPage:{ids:deliveries.map(item=>item.id),nextCursor:cursor?null:signalId(50),counts,tab:'waiting',query:''}}});
  });
  await page.route('**/api/installer/inbox',route=>{
    expect(route.request().method()).toBe('POST');
    expect(new URL(route.request().url()).search).toBe('');
    searched=route.request().postDataJSON().query;
    return route.fulfill({json:{...data,deliveries:[older],deliveryPage:{ids:[older.id],nextCursor:null,counts,tab:'waiting',query:searched}}});
  });
  await page.goto(`/installers/app?lang=${en?'en':'th'}`);
  const next=page.getByRole('button',{name:en?'Next enquiries':'คำขอหน้าถัดไป',exact:true});
  await expect(next).toBeVisible();
  await next.click();
  await expect(page.locator('.rows')).toContainText(older.homeownerName);
  await expect(page.getByText(en?'Page 2':'หน้า 2',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:en?'Previous enquiries':'คำขอหน้าก่อน',exact:true}).click();
  await expect(page.locator('.rows')).not.toContainText(older.homeownerName);
  const search=en?'Older synthetic enquiry':'คำขอทดสอบเก่า';
  await page.getByRole('searchbox').fill(search);
  await expect.poll(()=>searched).toBe(search);
  await expect(page.locator('.rows')).toContainText(older.homeownerName);
  expect(page.url()).not.toContain(encodeURIComponent(search));
});

test('failed private search retains the query and retries it without retyping',async({page})=>{
  const data=signalFixture('approved','en');
  data.deliveries=data.deliveries.filter(item=>!item.outcome&&!item.withdrawn);
  const pageInfo={ids:data.deliveries.map(item=>item.id),nextCursor:null,counts:{waiting:3,active:3,closed:2},tab:'waiting',query:''};
  let attempts=0;
  await page.route('**/api/installer/portal**',route=>route.fulfill({json:{...data,deliveryPage:pageInfo}}));
  await page.route('**/api/installer/inbox',route=>{
    attempts++;
    if(attempts===1)return route.fulfill({status:503,json:{error:'portal_unavailable'}});
    const query=route.request().postDataJSON().query;
    expect(query).toBe('Arun');
    return route.fulfill({json:{...data,deliveries:[data.deliveries[0]],deliveryPage:{...pageInfo,ids:[data.deliveries[0].id],query}}});
  });
  await page.goto('/installers/app?lang=en');
  await page.getByRole('searchbox').fill('Arun');
  await expect.poll(()=>attempts).toBe(1);
  await expect(page.getByRole('alert')).toContainText('Couldn’t load enquiries');
  await expect(page.getByRole('searchbox')).toHaveValue('Arun');
  await page.getByRole('button',{name:'Retry enquiries',exact:true}).click();
  await expect.poll(()=>attempts).toBe(2);
  await expect(page.locator('.rows')).toContainText('Arun');
});
