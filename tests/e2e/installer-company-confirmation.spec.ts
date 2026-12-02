import {expect, test} from '@playwright/test';
import {mockSignalPortal, signalFixture, signalId} from './signal-fixtures';

test.use({serviceWorkers: 'block', viewport: {width: 390, height: 844}});

for (const scenario of ['same-account-en', 'same-account-th', 'different-user', 'different-company'] as const) {
  test(`company creation confirmation survives only its acknowledged account refresh: ${scenario}`, async ({page}) => {
    const lang = scenario === 'same-account-th' ? 'th' : 'en';
    const en = lang === 'en';
    const sameAccount = scenario.startsWith('same-account');
    const {data} = await mockSignalPortal(page, 'nocompany', lang);
    let release = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    let created = false;
    const companyId = signalId(777);
    await page.route('**/api/installer/portal**', async route => {
      if (route.request().method() === 'GET') {
        if (created) await pending;
        return route.fulfill({json: data});
      }
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON().action).toBe('create-company');
      data.company = {...signalFixture('pending', lang).company!, id: scenario === 'different-company' ? signalId(778) : companyId};
      if (scenario === 'different-user') data.session.user = {...data.session.user, id: signalId(889)};
      created = true;
      return route.fulfill({status: 201, json: {ok: true, companyId}});
    });
    try {
      await page.goto(`/installers?view=profile&lang=${lang}`);
      await page.getByLabel(en ? 'Company name' : 'ชื่อบริษัท', {exact: true}).fill('Synthetic new company');
      await page.getByLabel(en ? 'Company phone' : 'โทรศัพท์บริษัท', {exact: true}).fill('0800000000');
      await page.getByRole('button', {name: en ? 'Bangkok' : 'กรุงเทพมหานคร', exact: true}).click();
      const create = page.getByRole('button', {name: en ? 'Create company' : 'สร้างบริษัท', exact: true});
      await create.click();
      const confirmation = page.locator('.toast[role="status"]');
      // Acknowledge first, then deliver the refreshed company identity. The
      // confirmation must survive that refresh, not just flash before it.
      await expect(confirmation).toHaveText(en ? 'Saved.' : 'บันทึกแล้ว');
      release();
      await expect(create).toHaveCount(0);
      if (sameAccount) {
        await expect(confirmation).toHaveText(en ? 'Saved.' : 'บันทึกแล้ว');
        await page.getByLabel(en ? 'Account menu' : 'เมนูบัญชี', {exact: true}).filter({visible: true}).click();
        await page.getByRole('button', {name: en ? 'Switch to Thai' : 'Switch to English', exact: true}).filter({visible: true}).click();
        await expect(confirmation).toHaveText(en ? 'บันทึกแล้ว' : 'Saved.');
      } else {
        await expect(confirmation).toHaveCount(0);
      }
    } finally { release(); }
  });
}
