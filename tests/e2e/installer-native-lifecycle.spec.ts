import {expect,test} from '@playwright/test';
import {mockSignalPortal,signalId} from './signal-fixtures';

// Keep synthetic API interceptions deterministic; the real offline-worker case runs separately.
test.use({serviceWorkers:'block'});

test('native text zoom updates the compact call dock without DOM style or resize events',async({page})=>{
  await mockSignalPortal(page,'approved','en');
  await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=en`);
  await expect(page.locator('.ns-card')).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute('data-large-text');
  await expect(page.locator('.ns-dock-name')).toBeVisible();
  await page.evaluate(()=>{
    const computed=window.getComputedStyle.bind(window);
    // Native WebView textZoom changes computed text without changing DOM attributes.
    window.getComputedStyle=(element,pseudo)=>{
      const style=computed(element,pseudo);
      return element!==document.documentElement?style:new Proxy(style,{get(target,key){
        if(key==='fontSize')return '32px';
        const value=Reflect.get(target,key,target);
        return typeof value==='function'?value.bind(target):value;
      }});
    };
    window.dispatchEvent(new Event('installer-text-size-change'));
  });
  expect(await page.evaluate(()=>document.documentElement.style.fontSize)).toBe('');
  await expect(page.locator('html')).toHaveAttribute('data-large-text','');
  await expect(page.locator('.ns-dock-name')).toBeHidden();
});

test('native background saves a focused dirty note even while the document remains visible',async({page})=>{
  const {actions,data}=await mockSignalPortal(page,'approved','en');
  await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=en`);
  await expect(page.getByRole('heading',{level:1,name:'Arun'})).toBeFocused();
  const notes=page.getByLabel('Notes for your team',{exact:true});
  await notes.fill('Synthetic visit note before an interruption');
  await expect(notes).toBeFocused();
  expect(actions).toHaveLength(0);
  expect(await page.evaluate(()=>document.visibilityState)).toBe('visible');
  await page.evaluate(()=>window.dispatchEvent(new Event('installer-background')));
  await expect.poll(()=>actions).toEqual([{action:'save-team-notes',deliveryId:signalId(39),notes:'Synthetic visit note before an interruption',revision:1}]);
  await expect(page.locator('[id^="notes-status-"]')).toHaveText(/^Saved /);
  await expect(notes).toBeFocused();
  expect(data.deliveries[0].teamNotes).toBe('Synthetic visit note before an interruption');
  expect(data.deliveries[0].notesRevision).toBe(2);
});

test('native foreground refreshes new enquiries and withdrawn access without a visibility change',async({page})=>{
  const {data}=await mockSignalPortal(page,'approved','en');
  await page.goto('/installers/app?lang=en');
  await expect(page.locator('.rows')).toContainText('Arun');
  data.deliveries.push({...data.deliveries[0],id:signalId(999),reference:'SM-SYNTHETIC-999',homeownerName:'New synthetic enquiry'});
  expect(await page.evaluate(()=>document.visibilityState)).toBe('visible');
  await page.evaluate(()=>window.dispatchEvent(new Event('installer-foreground')));
  await expect(page.locator('.rows')).toContainText('New synthetic enquiry');

  await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=en`);
  await expect(page.getByRole('heading',{level:1,name:'Arun'})).toBeVisible();
  Object.assign(data.deliveries[0],{withdrawn:true,homeownerName:'',phone:'',location:'',assessment:{},teamNotes:''});
  await page.evaluate(()=>window.dispatchEvent(new Event('installer-foreground')));
  await expect(page.getByRole('heading',{level:1,name:'Access withdrawn'})).toBeVisible();
  await expect(page.getByLabel('Notes for your team',{exact:true})).toHaveCount(0);
  await expect(page.locator('.a-detail')).not.toContainText('Arun');
});
