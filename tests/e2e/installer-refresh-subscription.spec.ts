import {expect,test,type Page} from '@playwright/test';
import {mockSignalPortal,signalId} from './signal-fixtures';

// The real offline worker is covered separately; keep these API fixtures intercepted.
test.use({serviceWorkers:'block'});

async function probe(page:Page){
  await page.addInitScript(()=>{
    const history:unknown[]=[];
    const active=new Set<EventListenerOrEventListenerObject>();
    const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener=function(type,listener,options){
      if(this===window&&type==='online'&&listener){active.add(listener);history.push({event:'add-online',at:performance.now(),active:active.size});}
      return add.call(this,type,listener,options);
    };
    EventTarget.prototype.removeEventListener=function(type,listener,options){
      if(this===window&&type==='online'&&listener){active.delete(listener);history.push({event:'remove-online',at:performance.now(),active:active.size});}
      return remove.call(this,type,listener,options);
    };
    for(const [target,name] of [[window,'online'],[document,'visibilitychange']] as const)add.call(target,name,()=>{
      history.push({event:name,at:performance.now(),visibility:document.visibilityState,onlineListeners:active.size,hasInbox:!!document.querySelector('.a-list'),hasDetail:!!document.querySelector('.a-detail')});
    });
    Object.assign(window,{installerRefreshProbe:history});
  });
}

for(const mode of ['withdrawal','new-enquiry'] as const)test(`foreground ${mode} subscribes before visible workspace interaction`,async({page},testInfo)=>{
  await probe(page);
  const requests:{url:string;method:string}[]=[];
  page.on('request',request=>{if(request.url().includes('/api/installer/portal'))requests.push({url:request.url(),method:request.method()});});
  const {data}=await mockSignalPortal(page,'approved','en');
  try{
    if(mode==='withdrawal'){
      await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=en`);
      await expect(page.locator('a[href^="tel:"]').first()).toBeVisible();
      Object.assign(data.deliveries[0],{withdrawn:true,homeownerName:'',phone:'',teamNotes:''});
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    }else{
      await page.goto('/installers/app?lang=en');
      await expect(page.locator('.a-list')).toBeVisible();
      data.deliveries.unshift({...data.deliveries[0],id:signalId(777),homeownerName:'New synthetic enquiry'});
      await page.evaluate(()=>window.dispatchEvent(new Event('online')));
      await expect(page.getByRole('link').filter({hasText:'New synthetic enquiry'})).toBeVisible();
    }
  }finally{
    const events=await page.evaluate(()=>(window as unknown as {installerRefreshProbe:unknown[]}).installerRefreshProbe);
    await testInfo.attach('refresh-lifecycle',{body:JSON.stringify({events,requests},null,2),contentType:'application/json'});
  }
});

test('reconnect at the first workspace commit is not lost before passive subscriptions',async({page},testInfo)=>{
  await probe(page);
  await page.addInitScript(()=>{
    const observer=new MutationObserver(()=>{
      if(!document.querySelector('.a-list'))return;
      observer.disconnect();
      window.dispatchEvent(new Event('online'));
    });
    observer.observe(document,{childList:true,subtree:true});
  });
  const {data}=await mockSignalPortal(page,'approved','en');
  const first=structuredClone(data);
  data.deliveries.unshift({...data.deliveries[0],id:signalId(777),homeownerName:'New synthetic enquiry'});
  let reads=0;
  await page.route('**/api/installer/portal**',route=>++reads===1?route.fulfill({json:first}):route.fallback());
  try{
    await page.goto('/installers/app?lang=en');
    await expect(page.getByRole('link').filter({hasText:'New synthetic enquiry'})).toBeVisible();
  }finally{
    const events=await page.evaluate(()=>(window as unknown as {installerRefreshProbe:unknown[]}).installerRefreshProbe);
    await testInfo.attach('refresh-lifecycle',{body:JSON.stringify({events,reads},null,2),contentType:'application/json'});
  }
});
