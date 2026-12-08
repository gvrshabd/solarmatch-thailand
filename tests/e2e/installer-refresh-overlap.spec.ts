import {expect,test} from '@playwright/test';
import {mockSignalPortal,signalId} from './signal-fixtures';

test.use({serviceWorkers:'block'});

test('reconnect during an older foreground refresh revalidates after it completes',async({page},testInfo)=>{
  const {data}=await mockSignalPortal(page,'approved','en');
  let holdNext=false,held=false,reads=0,release=()=>{};
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/installer/portal**',async route=>{
    if(route.request().method()!=='GET')return route.fallback();
    reads++;
    if(!holdNext)return route.fallback();
    holdNext=false;held=true;
    const snapshot=JSON.stringify(data);
    await pending;
    return route.fulfill({contentType:'application/json',body:snapshot});
  });
  try{
    await page.goto('/installers/app?lang=en');
    await expect(page.locator('.a-list')).toBeVisible();
    holdNext=true;
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(()=>held).toBe(true);
    const readsWhenHeld=reads;
    data.deliveries.unshift({...data.deliveries[0],id:signalId(778),homeownerName:'Later synthetic enquiry'});
    // Native resume and reconnect can both arrive while the old response is in flight.
    await page.evaluate(()=>{
      window.dispatchEvent(new Event('online'));
      window.dispatchEvent(new Event('installer-foreground'));
    });
    release();
    await expect(page.getByRole('link').filter({hasText:'Later synthetic enquiry'})).toBeVisible();
    expect(reads,'A burst of refresh signals needs one additional fresh read').toBe(readsWhenHeld+1);
  }finally{
    release();
    await testInfo.attach('overlapping-refresh',{body:JSON.stringify({held,reads}),contentType:'application/json'});
  }
});

test('a queued reconnect cannot restart reads after the account becomes unauthorized',async({page})=>{
  await mockSignalPortal(page,'approved','en');
  let holdNext=false,held=false,reads=0,release=()=>{};
  const pending=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/installer/portal**',async route=>{
    if(route.request().method()!=='GET')return route.fallback();
    reads++;
    if(!holdNext)return route.fallback();
    holdNext=false;held=true;
    await pending;
    return route.fulfill({status:401,json:{error:'unauthorized'}});
  });
  try{
    await page.goto('/installers/app?lang=en');
    await expect(page.locator('.a-list')).toBeVisible();
    holdNext=true;
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(()=>held).toBe(true);
    const readsWhenHeld=reads;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    release();
    await expect(page.locator('#auth-email')).toBeVisible();
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    expect(reads).toBe(readsWhenHeld);
    await expect(page.locator('.a-list')).toHaveCount(0);
  }finally{release();}
});
