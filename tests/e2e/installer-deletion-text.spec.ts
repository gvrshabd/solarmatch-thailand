import {expect,test} from '@playwright/test';

for(const lang of ['th','en'])test(`public deletion instructions scale to 200% text in ${lang}`,async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto(`/installers/delete-account?lang=${lang}`);
  const content=page.locator('.account-deletion-page');
  await expect(content.getByRole('heading',{level:1})).toBeVisible();
  const textSizes=()=>content.locator('h1,h2,p,li,.lnk').evaluateAll(elements=>elements.map(element=>parseFloat(getComputedStyle(element).fontSize)));
  await page.evaluate(()=>{document.documentElement.style.fontSize='16px';});
  const normal=await textSizes();
  await page.evaluate(()=>{document.documentElement.style.fontSize='32px';});
  const enlarged=await textSizes();
  expect(enlarged).toEqual(normal.map(size=>size*2));
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const lastParagraph=content.locator('article>p').last();
  await lastParagraph.scrollIntoViewIfNeeded();
  await expect(lastParagraph).toBeVisible();
});
