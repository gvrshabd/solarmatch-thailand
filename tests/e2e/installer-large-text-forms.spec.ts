import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {mockSignalPortal, signalId} from './signal-fixtures';

test.use({viewport: {width: 390, height: 844}, serviceWorkers: 'block'});

for (const lang of ['th', 'en'] as const) for (const kind of ['visit', 'quote'] as const) {
  test(`${kind} controls contain readable values at 200% text in ${lang}`, async ({page}) => {
    const {actions} = await mockSignalPortal(page, 'approved', lang);
    await page.goto(`/installers/app/enquiry/${signalId(33)}?lang=${lang}&tab=active`);
    const card = page.getByRole('region', {name: lang === 'en' ? 'Next step' : 'ขั้นต่อไป'});
    await expect(card.getByLabel(lang === 'en' ? 'Another date' : 'เลือกวันอื่น', {exact: true})).toBeVisible();
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    if (kind === 'quote') await card.getByRole('button', {name: lang === 'en' ? 'Already sent a quote?' : 'ส่งใบเสนอราคาแล้ว?', exact: true}).click();
    const form = card.locator('.ns-form');
    const fields = form.locator('.ns-field input, .ns-field select');
    await expect(fields).toHaveCount(kind === 'visit' ? 2 : 1);
    if (kind === 'quote') await fields.fill('123456');
    await page.evaluate(() => document.fonts.ready);
    const layout = await form.evaluate(node => {
      const box = node.getBoundingClientRect();
      const bounds = [...node.querySelectorAll(':scope > *, .ns-field input, .ns-field select')].flatMap(child => {
        const rect = child.getBoundingClientRect();
        return rect.left < box.left - 1 || rect.right > box.right + 1 ? [{element: child.tagName, left: rect.left, right: rect.right, formLeft: box.left, formRight: box.right}] : [];
      });
      const fields = [...node.querySelectorAll('input:not([type=radio]), select')].map(field => {
        const style = getComputedStyle(field);
        return {element: field.tagName, font: parseFloat(style.fontSize), contentHeight: field.getBoundingClientRect().height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - parseFloat(style.borderTopWidth) - parseFloat(style.borderBottomWidth)};
      });
      return {bounds, fields};
    });
    expect.soft(layout.bounds).toEqual([]);
    for (const field of layout.fields) {
      expect.soft(field.font).toBe(32);
      expect.soft(field.contentHeight, `${field.element} must fit its enlarged text`).toBeGreaterThanOrEqual(field.font);
    }
    if (process.env.INSTALLER_FORM_SCREENS) {
      const directory = join(process.env.INSTALLER_FORM_SCREENS, lang); mkdirSync(directory, {recursive: true});
      await fields.last().scrollIntoViewIfNeeded();
      await page.screenshot({path: join(directory, `${kind}-viewport-390-200.png`), animations: 'disabled', scale: 'css'});
      await form.screenshot({path: join(directory, `${kind}-390-200.png`), animations: 'disabled'});
    }
    if (kind === 'visit') {
      await card.getByLabel(lang === 'en' ? 'Another date' : 'เลือกวันอื่น', {exact: true}).fill('2026-12-15');
      await card.getByLabel(lang === 'en' ? 'Time in Thailand' : 'เวลาประเทศไทย').selectOption('14:30');
      await card.getByRole('button', {name: lang === 'en' ? 'Save visit' : 'บันทึกนัดหมาย', exact: true}).click();
      expect(actions.at(-1)).toMatchObject({action: 'report-outcome', siteVisitAt: '2026-12-15T07:30:00.000Z'});
    } else {
      await card.getByRole('button', {name: lang === 'en' ? 'Save quote' : 'บันทึกใบเสนอราคา', exact: true}).click();
      expect(actions.at(-1)).toMatchObject({action: 'report-outcome', quoteAmountThb: 123456});
    }
  });
}
