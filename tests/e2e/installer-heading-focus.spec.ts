import {expect, test, type Page} from '@playwright/test';
import {mockSignalPortal, signalId} from './signal-fixtures';

test.use({serviceWorkers: 'block'});

// Reproduce a slow phone: render the form, but deliver its queued heading-focus
// animation frame only after the installer starts editing.
async function delayHeadingFrames(page: Page) {
  // The fixture clock replaces RAF during page initialization in Chromium.
  // Install after that initialization, before the response can render a heading.
  let installed = false;
  await page.route('**/api/installer/portal**', async route => {
    if (route.request().method() !== 'GET' || installed) return route.fallback();
    // Claim installation before awaiting page code. Later refreshes can arrive
    // during teardown and must not evaluate against the closing page.
    installed = true;
    await page.evaluate(() => {
      const request = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      const pending = new Map<number, () => void>();
      let released = false;
      window.requestAnimationFrame = callback => {
        const id = request(time => {
          if (!released && document.getElementById('installer-page-title')) pending.set(id, () => callback(time));
          else callback(time);
        });
        return id;
      };
      window.cancelAnimationFrame = id => { pending.delete(id); cancel(id); };
      Object.assign(window, {
        pendingHeadingFrames: () => pending.size,
        releaseHeadingFrames: () => {
          released = true;
          const callbacks = [...pending.values()];
          pending.clear();
          for (const callback of callbacks) callback();
        },
      });
    });
    await route.fallback();
  });
}

async function awaitHeadingFrame(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as {pendingHeadingFrames: () => number}).pendingHeadingFrames())).toBeGreaterThan(0);
}

async function releaseHeadingFrames(page: Page) {
  await page.evaluate(() => (window as unknown as {releaseHeadingFrames: () => void}).releaseHeadingFrames());
}

for (const lang of ['th', 'en'] as const) {
  test(`a delayed route heading does not interrupt the visit date in ${lang}`, async ({page}) => {
    const {actions} = await mockSignalPortal(page, 'approved', lang);
    await delayHeadingFrames(page);
    await page.goto(`/installers/app/enquiry/${signalId(33)}?lang=${lang}&tab=active`);
    const card = page.getByRole('region', {name: lang === 'en' ? 'Next step' : 'ขั้นต่อไป'});
    const date = card.getByLabel(lang === 'en' ? 'Another date' : 'เลือกวันอื่น', {exact: true});
    await expect(date).toBeVisible();
    await awaitHeadingFrame(page);
    await date.focus();
    await expect(date).toBeFocused();
    await releaseHeadingFrames(page);
    await expect(date).toBeFocused();
    await date.fill('2026-12-15');
    await expect(date).toHaveValue('2026-12-15');
    await card.getByLabel(lang === 'en' ? 'Time in Thailand' : 'เวลาประเทศไทย').selectOption('14:30');
    await card.getByRole('button', {name: lang === 'en' ? 'Save visit' : 'บันทึกนัดหมาย', exact: true}).click();
    expect(actions.at(-1)).toMatchObject({action: 'report-outcome', deliveryId: signalId(33), siteVisitAt: '2026-12-15T07:30:00.000Z'});
  });
}

test('a delayed route heading does not interrupt enquiry search', async ({page}) => {
  await mockSignalPortal(page, 'approved', 'en');
  await delayHeadingFrames(page);
  await page.goto('/installers/app?lang=en');
  const search = page.getByRole('searchbox');
  await expect(search).toBeVisible();
  await awaitHeadingFrame(page);
  await search.fill('Kanya');
  await releaseHeadingFrames(page);
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('Kanya');
});

test('a delayed route heading still receives focus when nobody starts editing', async ({page}) => {
  await mockSignalPortal(page, 'approved', 'en');
  await delayHeadingFrames(page);
  await page.goto('/installers/app?lang=en');
  const heading = page.getByRole('heading', {level: 1, name: 'Enquiries'});
  await expect(heading).toBeVisible();
  await awaitHeadingFrame(page);
  await releaseHeadingFrames(page);
  await expect(heading).toBeFocused();
});

for (const basePath of ['/installers', '/installers/app']) for (const lang of ['th', 'en'] as const) {
  test(`selecting the current enquiry tab announces its heading in ${lang} at ${basePath}`, async ({page}) => {
    await mockSignalPortal(page, 'approved', lang);
    await page.setViewportSize({width: 390, height: 844});
    await page.goto(`${basePath}?view=inbox&lang=${lang}`);
    const heading = page.locator('#installer-page-title');
    await expect(heading).toBeFocused();
    const currentTab = page.locator('nav:visible a[aria-current="page"]');
    await expect(currentTab).toHaveCount(1);
    // Keyboard users can select the current tab again; no route-state value
    // changes, but that explicit navigation still needs its heading announced.
    await currentTab.focus();
    await expect(currentTab).toBeFocused();
    await currentTab.press('Enter');
    await expect(heading).toBeFocused();
    await expect(currentTab).toHaveAttribute('aria-current', 'page');
  });
}
