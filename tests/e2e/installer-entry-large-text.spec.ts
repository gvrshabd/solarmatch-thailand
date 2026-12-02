import {expect,test} from '@playwright/test';
import {mockSignalPortal} from './signal-fixtures';

test.use({serviceWorkers:'block'});

for(const lang of ['th','en'] as const)test(`password remains readable when revealed at 200% text in ${lang}`,async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  await mockSignalPortal(page,'approved',lang);
  await page.route('**/api/installer/portal**',route=>route.fulfill({status:401,json:{error:'unauthorized'}}));
  await page.goto(`/installers/app?lang=${lang}`);
  const password=page.locator('#auth-password');
  await expect(password).toBeVisible();
  await page.evaluate(()=>{document.documentElement.style.fontSize='32px';});
  // Deliberately invalid, fictional text: never submit a sign-in request.
  await password.fill('gypq');
  await page.locator('.entry-reveal').click();
  await expect(password).toHaveAttribute('type','text');
  await expect(password).toHaveValue('gypq');
  const metrics=await password.evaluate(input=>{
    const style=getComputedStyle(input),rect=input.getBoundingClientRect();
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d')!;
    context.font=style.font;
    return {
      font:parseFloat(style.fontSize),
      innerWidth:rect.width-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-parseFloat(style.borderLeftWidth)-parseFloat(style.borderRightWidth),
      sampleWidth:context.measureText((input as HTMLInputElement).value).width,
      viewportFits:innerWidth===390&&document.documentElement.scrollWidth<=391,
    };
  });
  await page.locator('.entry-password').screenshot({path:testInfo.outputPath(`password-${lang}-200.png`)});
  expect(metrics.font).toBe(32);
  expect(metrics.innerWidth,'The revealed four-character sample must fit inside the editable text area').toBeGreaterThanOrEqual(metrics.sampleWidth);
  expect(metrics.viewportFits).toBe(true);
  await page.locator('.entry-reveal').click();
  await expect(password).toHaveAttribute('type','password');
  await expect(password).toHaveValue('gypq');
});
