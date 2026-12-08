import { expect, test } from '@playwright/test';
import { mockSignalPortal, signalId } from './signal-fixtures';

test.use({ serviceWorkers: 'block', trace: 'off', viewport: { width: 390, height: 844 } });

test('a different user in the same company gets a fresh notes editor and no previous draft', async ({ page }) => {
  const { data } = await mockSignalPortal(page, 'approved', 'en');
  const delivery = data.deliveries.find(item => item.id === signalId(30))!;
  delivery.teamNotes = 'Original server note';
  await page.goto(`/installers/app/enquiry/${delivery.id}?lang=en&tab=active`);
  const notes = page.getByLabel('Notes for your team', { exact: true });
  await expect(notes).toHaveValue('Original server note');
  await page.getByRole('button', { name: 'Quote sent', exact: true }).click();
  await page.getByLabel('Quote amount (฿, optional)').fill('123456');

  data.session.user = { ...data.session.user, id: signalId(888), email: 'second-account@example.test' };
  delivery.teamNotes = 'Second account server note';
  delivery.notesRevision = (delivery.notesRevision ?? 0) + 1;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(notes).toHaveValue('Second account server note');
  await expect(page.getByLabel('Quote amount (฿, optional)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Quote sent', exact: true }).click();
  await expect(page.getByLabel('Quote amount (฿, optional)')).toHaveValue('');
  await notes.fill('A note from the second account');
  await notes.blur();
  await expect(page.locator('[id^="notes-status-"]')).toHaveText(/^Saved /);
});

test('a different user in the same company cannot inherit the deletion password', async ({ page }) => {
  const { data, actions } = await mockSignalPortal(page, 'approved', 'en');
  await page.goto('/installers/app?view=profile&lang=en');
  await page.locator('.account-delete summary').click();
  const password = page.getByLabel('Current password', { exact: true });
  await password.fill('SYNTHETIC_PREVIOUS_USER_PASSWORD');
  await expect(password).not.toHaveValue('');

  data.session.user = { ...data.session.user, id: signalId(888), email: 'next-synthetic-account@example.test' };
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.account-email')).toHaveText('next-synthetic-account@example.test');
  await expect(password).toHaveValue('');
  expect(actions).toEqual([]); // No deletion or other write is needed to expose this state leak.
});

test('a foreground refresh keeps a dirty note and its original revision during a conflicting save', async ({ page }) => {
  const { data } = await mockSignalPortal(page, 'approved', 'en');
  const delivery = data.deliveries.find(item => item.id === signalId(39))!;
  delivery.teamNotes = 'Original server note';
  delivery.notesRevision = 0;
  const writes: { notes: string; revision: number }[] = [];
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/installer/portal**', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    const body = route.request().postDataJSON();
    expect(body.action).toBe('save-team-notes');
    writes.push({ notes: body.notes, revision: body.revision });
    if (writes.length === 1) await pending;
    return route.fulfill({ status: 409, json: { error: 'notes_changed_or_unavailable' } });
  });
  await page.goto(`/installers/app/enquiry/${delivery.id}?lang=en`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const notes = page.getByLabel('Notes for your team', { exact: true });
  try {
    await notes.fill('My unsaved draft');
    await notes.blur();
    await expect.poll(() => writes.length).toBe(1);
    delivery.teamNotes = 'A newer teammate note';
    delivery.notesRevision = 1;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(page.locator('[id^="notes-status-"]')).toContainText('Your edit is still here');
    await expect(notes).toHaveValue('My unsaved draft');
    release();
    await expect(page.getByRole('button', { name: 'Retry saving' })).toBeEnabled();
    await page.getByRole('button', { name: 'Retry saving' }).click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes).toEqual([{ notes: 'My unsaved draft', revision: 0 }, { notes: 'My unsaved draft', revision: 0 }]);
  } finally { release(); }
});
