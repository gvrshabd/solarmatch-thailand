import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/server/runtime', () => ({ getRuntimeEnv: () => ({
  INSTALLER_PLATFORM_MODE: 'local-test',
  PHONE_VERIFICATION_SECRET: 'synthetic-phone-secret-at-least-thirty-two-characters',
}) }));
import { FixtureDatabase, seedFixture, seedLead } from '../installer/fixtures';
import { allocateEnquiry } from '@/lib/installer/deliveries';
import { changeWorkflow, undoWorkflow } from '@/lib/installer/enquiry-workflow';

describe('workflow acknowledgement timing', () => {
  let fixture: FixtureDatabase | undefined;
  afterEach(() => { fixture?.close(); vi.useRealTimers(); });

  it('provides a relative UI window while the server still rejects an expired undo', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-11T03:00:00Z'));
    fixture = new FixtureDatabase();
    const db = fixture.d1();
    await seedFixture(db);
    const lead = await seedLead(db);
    const company = 'synthetic-company-1';
    const { allocated } = await allocateEnquiry(db, lead.enquiryId, 'fixture', [company]);
    const receipt = await changeWorkflow(db, company, 'synthetic-user', allocated[0], { action: 'report-outcome', outcome: 'won', revision: 0 });
    expect(receipt).toMatchObject({ ok: true, undoWindowMs: 6000, undoExpiresAt: '2026-10-11T03:00:06.000Z' });
    if (!('undoId' in receipt) || !receipt.undoId) throw new Error('Expected a workflow receipt');
    vi.advanceTimersByTime(6001);
    expect(await undoWorkflow(db, company, 'synthetic-user', allocated[0], receipt.undoId)).toEqual({ error: 'undo_expired_or_changed' });
    expect(fixture.sqlite.prepare('SELECT outcome_status FROM lead_recipient_deliveries WHERE id=?').get(allocated[0])?.outcome_status).toBe('won');
  });
});
