import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { mockSignalPortal, signalId } from './signal-fixtures';

test.use({ serviceWorkers: 'block', trace: 'off', viewport: { width: 390, height: 844 } });

for (const lang of ['th', 'en'] as const) {
  test(`open workspace responds to system text changes in ${lang}`, async ({ page }) => {
    await mockSignalPortal(page, 'approved', lang);
    await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=${lang}`);
    await expect(page.locator('.ns-card')).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-large-text');
    // Exercise a live computed-font change after mount. Native Dynamic Type
    // still requires iOS testing; the old mount-only check missed this update.
    await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
    if (process.env.INSTALLER_REVIEW_SCREENS) {
      const directory = join(process.env.INSTALLER_REVIEW_SCREENS, lang);
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: join(directory, 'live-text-200.png'), fullPage: true });
    }
    await expect(page.locator('html')).toHaveAttribute('data-large-text', '');
    await expect(page.locator('.ns-dock-name')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.evaluate(() => { document.documentElement.style.fontSize = '16px'; });
    await expect(page.locator('html')).not.toHaveAttribute('data-large-text');
    await expect(page.locator('.ns-dock-name')).toBeVisible();
  });
}

test('native keyboard insets distinguish split screen and an already open keyboard', async ({ page }) => {
  await mockSignalPortal(page, 'approved', 'en');
  await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    document.documentElement.dataset.nativeKeyboard = 'open';
  }));
  await page.goto(`/installers/app/enquiry/${signalId(39)}?lang=en`);
  await expect(page.locator('.ns-card')).toBeVisible();
  const dock = page.locator('.ns-dock');
  await expect(dock).toHaveCount(0);
  await page.evaluate(() => {
    document.documentElement.dataset.nativeKeyboard = 'closed';
    window.dispatchEvent(new CustomEvent('installer-keyboard-change', { detail: { open: false } }));
  });
  await expect(dock).toBeVisible();
  await page.locator('textarea[id^="team-notes-"]').focus();
  await page.setViewportSize({ width: 390, height: 527 });
  // A hardware keyboard or split window has no IME occlusion, even with focus.
  await expect(dock).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.dataset.nativeKeyboard = 'open';
    window.dispatchEvent(new CustomEvent('installer-keyboard-change', { detail: { open: true } }));
  });
  await expect(dock).toHaveCount(0);
});

test('returning to the app refreshes withdrawn contact details without a reload', async ({ page }) => {
  const { data } = await mockSignalPortal(page, 'approved', 'en');
  const delivery = data.deliveries.find(item => item.id === signalId(39))!;
  await page.goto(`/installers/app/enquiry/${delivery.id}?lang=en`);
  await expect(page.locator('a[href^="tel:"]').first()).toBeVisible();
  delivery.withdrawn = true;
  delivery.homeownerName = '';
  delivery.phone = '';
  delivery.teamNotes = '';
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
  await expect(page.locator('.ns-card')).toHaveCount(0);
});

test('returning to the inbox finds newly delivered enquiries', async ({ page }) => {
  const { data } = await mockSignalPortal(page, 'approved', 'en');
  const next = { ...data.deliveries[0], id: signalId(777), homeownerName: 'New synthetic enquiry' };
  await page.goto('/installers/app?lang=en');
  await expect(page.locator('.a-list')).toBeVisible();
  data.deliveries.unshift(next);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('link').filter({ hasText: next.homeownerName })).toBeVisible();
});

test('a failed resume refresh preserves an unfinished quote', async ({ page }) => {
  await mockSignalPortal(page, 'approved', 'en');
  await page.goto(`/installers/app/enquiry/${signalId(30)}?lang=en`);
  await page.getByRole('button', { name: 'Quote sent', exact: true }).click();
  const quote = page.getByLabel(/Quote amount/);
  await quote.fill('123456');
  let refreshes = 0;
  await page.route('**/api/installer/portal**', route => {
    refreshes++;
    return route.fulfill({ status: 503, json: { error: 'temporarily_unavailable' } });
  });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => refreshes).toBe(1);
  await expect(quote).toHaveValue('123456');
  await expect(page.getByRole('alert')).toContainText('refresh');
});
