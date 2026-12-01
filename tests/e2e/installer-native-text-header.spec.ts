import {expect,test} from '@playwright/test';
import {mockSignalPortal} from './signal-fixtures';

test.use({serviceWorkers:'block'});

for(const width of [320,390])for(const lang of ['th','en'] as const)test(`company heading and account remain inside ${width}px at native 200% text in ${lang}`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await mockSignalPortal(page,'approved',lang);
  await page.goto(`/installers/app?view=profile&lang=${lang}`);
  const heading=page.locator('.phead h1');
  await expect(heading).toHaveText(lang==='en'?'Company':'บริษัท');
  // Android's WebView textZoom doubles the fixed English 34px title to 68px
  // (the Thai title uses 30px). Keep the actual language-specific base size.
  // Root-font-only scaling does not exercise that native condition.
  await page.evaluate(()=>document.fonts.ready);
  const enlarged=await heading.evaluate(node=>{
    const size=parseFloat(getComputedStyle(node).fontSize)*2;
    (node as HTMLElement).style.fontSize=size+'px';return size;
  });
  expect(enlarged).toBe(lang==='en'?68:60);
  await expect(heading).toHaveCSS('font-size',enlarged+'px');
  const layout=await page.locator('.phead').evaluate(header=>{
    const title=header.querySelector('h1')!;
    const account=header.querySelector('.acct.end')!;
    const range=document.createRange();range.selectNodeContents(title);
    return {accountRight:account.getBoundingClientRect().right,titleRight:range.getBoundingClientRect().right,scrollWidth:document.documentElement.scrollWidth};
  });
  // A mobile layout viewport can expand with its content. Compare to the intended
  // physical/CSS viewport, not innerWidth, which also expanded in the native failure.
  expect(layout.accountRight).toBeLessThanOrEqual(width);
  expect(layout.titleRight).toBeLessThanOrEqual(width);
  expect(layout.scrollWidth).toBeLessThanOrEqual(width);
});
