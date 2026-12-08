import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {expect,test} from '@playwright/test';
import {mockSignalPortal,signalReady} from './signal-fixtures';

test.use({viewport:{width:390,height:844},serviceWorkers:'block',trace:'off'});

for(const width of [320,390])for(const lang of ['th','en'] as const)test(`navigation labels stay separate at 200% text in ${lang} at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
    document.documentElement.style.fontSize='32px';
  }));
  await mockSignalPortal(page,'approved',lang);
  const failures:string[]=[];
  for(const view of ['inbox','credits','profile']){
    await page.goto(`/installers/app?view=${view}&lang=${lang}`);
    await signalReady(page);
    const nav=page.locator('.tabbar');
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link')).toHaveCount(3);
    const frames=await nav.locator('a').evaluateAll(links=>links.map(link=>{
      const label=link.querySelector('span')!;
      const range=document.createRange();range.selectNodeContents(label);
      const text=range.getBoundingClientRect(),box=link.getBoundingClientRect();
      return {label:label.textContent,font:parseFloat(getComputedStyle(label).fontSize),
        textLeft:text.left,textRight:text.right,boxLeft:box.left,boxRight:box.right};
    }));
    for(const frame of frames){
      expect(frame.font).toBe(28); // Preserve doubled .875rem text; no font-size cap.
      if(frame.textLeft<frame.boxLeft-1||frame.textRight>frame.boxRight+1||frame.boxLeft<0||frame.boxRight>width)
        failures.push(`${view}/${frame.label}: text ${frame.textLeft}..${frame.textRight}, link ${frame.boxLeft}..${frame.boxRight}`);
    }
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(process.env.INSTALLER_LARGE_TEXT_SCREENS){
      const dir=join(process.env.INSTALLER_LARGE_TEXT_SCREENS,lang);mkdirSync(dir,{recursive:true});
      await page.screenshot({path:join(dir,`${view}-${width}-200.png`),animations:'disabled'});
      await nav.screenshot({path:join(dir,`${view}-navigation-${width}-200.png`),animations:'disabled'});
    }
  }
  expect(failures).toEqual([]);
});

for(const lang of ['th','en'] as const)test(`service areas fit native 200% text in ${lang}`,async({page})=>{
  await mockSignalPortal(page,'approved',lang);
  await page.goto(`/installers/app?view=profile&lang=${lang}`);
  await signalReady(page);
  // Android WebView textZoom doubles this px-based 14.5px label to 29px.
  // Root-font-only browser emulation does not scale px text; reproduce that
  // observed native font size while keeping the actual 390px grid geometry.
  await page.addStyleTag({content:'.installer-app-workspace .atile {font-size:29px}'});
  const areas=page.locator('.agrid');
  await expect(areas.getByRole('button')).toHaveCount(6);
  const failures=await areas.locator('button').evaluateAll(buttons=>buttons.flatMap(button=>{
    const label=button.querySelector('span')!;
    const range=document.createRange();range.selectNodeContents(label);
    const text=range.getBoundingClientRect(),box=button.getBoundingClientRect();
    const font=parseFloat(getComputedStyle(label).fontSize);
    return font!==29||text.left<box.left||text.right>box.right||text.top<box.top||text.bottom>box.bottom
      ?[`${label.textContent}: text ${text.left}..${text.right}, button ${box.left}..${box.right}, font ${font}`]:[];
  }));
  if(process.env.INSTALLER_LARGE_TEXT_SCREENS){
    const dir=join(process.env.INSTALLER_LARGE_TEXT_SCREENS,lang);mkdirSync(dir,{recursive:true});
    await areas.screenshot({path:join(dir,'service-areas-native-text-390-200.png'),animations:'disabled'});
  }
  expect(failures).toEqual([]);
});
