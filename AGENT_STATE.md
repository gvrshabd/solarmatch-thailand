# Agent State: SolarMatch Thailand

Covers the installer app on `feat/installer-mobile-app` ([PR #2](https://github.com/gvrshabd/solarmatch-thailand/pull/2)) and independent fixes in [draft PR #3](https://github.com/gvrshabd/solarmatch-thailand/pull/3), from `codex/installer-review` into that feature branch. This public repository must contain no credentials, real customer data or local account details.

## Status

Review delivered from clean, latest base `08fc544`; the complete `34a3fd9..e819822` change was read. Final application source is `3cb324b`; later commits contain evidence and continuity documentation. No merge, deployment, remote migration, release signing or store submission was performed. Production configuration and Workers Builds integration are unchanged.

Claude reviewed PR #3 on 2026-12-08 and found one regression in the new draft handling, now fixed on this branch (see the last item under Verified fixes). Nothing else in the PR was changed.

## Verified fixes

- Atomic deletion and LINE disconnection; final-owner pause/operator review; staff links revoked with mint/read races closed. Staff are not promoted.
- Company-scoped inbox paging/private search reaches older waiting enquiries. Claim links survive paging and withdrawal redaction.
- Monotonic Undo, separate pending calls, memory-only interrupted form drafts and original workflow revisions. Notes conflict protection remains intact.
- Foreground/reconnect refresh, stale-response and identity isolation, including deletion-password clearing. Subscription, overlapping-refresh and delayed-focus races are fixed; company creation retains its acknowledged confirmation.
- Android renderer backoff, HTTP/transport distinction, configuration-change draft retention, native keyboard/lifecycle/text-size signals and actual background note saving.
- Demonstrated bilingual large-text navigation, service labels, Company heading, visit controls, password entry and public deletion text. Shorter SMS; new Thai remains draft for native review.
- Review follow-up (2026-12-08): a visit or quote form kept open across the installer's own call log or Undo was rejected on Save with "This enquiry changed", because their own write had moved the revision. After each of the installer's accepted writes, `NextStep` now moves drafts pinned to that revision forward by one and remounts the open form. A draft pinned to an older revision, for example after a teammate's change, still meets the conflict check. Five regression cases in `installer-workflow-conflicts.spec.ts` failed before the fix.

## Verification

Synthetic accounts only; no call or message sent. See `mobile/review/codex/VERIFICATION.txt`, `verification-results.json`, the screenshot gallery and native report for exact scopes and all 11 lead dispositions.

- `pnpm lint`: zero errors, 15 existing warnings. `pnpm typecheck`: passed.
- `pnpm test --maxWorkers=1`: 776/776, 97 files, no skipped tests (140.92s). Compiled local build passed.
- All 400 browser cases in 27 installer specs are covered: Chromium 200 passed; WebKit 199 passed plus one existing service-worker skip. Both Pulse disabled-server cases per engine ran on port 3002. No inventory omissions or duplicates.
- Initial current-source batches: 398 passed, one Pulse global-budget failure, one skip. The test ended before the intentional interaction pause could expire. The entire Pulse file then passed 38/38 unchanged with one worker. This is not one uninterrupted all-green run; the report preserves the failure. No timeout/assertion was loosened and no case was newly skipped.
- Android JDK 17 / SDK 36: `assembleDebug testDebugUnitTest lintDebug` passed; three unit tests and clean lint. Native instrumentation 5/5 with failing-before evidence.
- Android 16 emulator: calls/process restart, unsent SMS, real app-switch note saving, Back, software IME, simulated transport-loss recovery and synthetic deletion passed. Local Backup Manager denied backup; phone transfer is unverified.
- Actual 200% Company layout passed Thai/English 390dp and English 320dp. Final form follow-up: Thai visit passed; English visit and both password cases were not run after two bounded navigation timeouts. Their browser results do not establish native passes.
- Thai/English before/after screenshots at 390px and 100/200% root text are delivered. Actual native font zoom is separate; root-font simulation does not uniformly enlarge fixed-pixel styles.
- Preview servers and emulator stopped. Isolated local database verified: collection off, delivery paused, payments/notifications off, test clock cleared. Emulator session restoration was confirmed after the first final-form attempt, not reverified after the second.
- Review follow-up fix, after a fresh `INSTALLER_LOCAL_TEST=true` build against mocked portal responses:
  - `installer-workflow-conflicts.spec.ts` passed 14/14 (7 cases on Chromium and WebKit). The 5 new cases failed on the unfixed build with the stale revision.
  - The six other specs that use the Next step card passed: 105 passed, 19 skipped by their own conditions (screen capture, synthetic demo, WebKit offline worker).
  - `pnpm typecheck` passed. `pnpm lint` shows 0 errors and the same 15 warnings.
  - Not rerun after the fix: the full 400-case browser inventory, the unit suite (no unit test imports `NextStep`), Android and any device.

## Remaining launch blockers

Complete the interrupted native field checks; build/run iOS on a Mac and test real Android/iPhone poor signal, spoken TalkBack/VoiceOver and a signed-in calendar. Physical transfer and hardware-keyboard/split-window behavior remain unverified. iOS saved-English startup, 160% zoom cap and server-error wording are source findings needing reproduction. Unsaved workflow drafts remain memory-only across process death.

Owner decisions: release/reviewer origin, retention/deletion and refunds, billing classification, signing, listing/privacy disclosures, native Thai approval and push-provider accounts. See `mobile/STORE_RELEASE.md` for priority and policy references.

The prior "no reproduced bugs", background-note pass and broad largest-text pass were contradicted. The untouched baseline 754-test claim was not independently completed; incomplete historical browser runs are not passes. The production Workers Builds failure was not investigated or changed.

Last updated: 2026-12-08 (ICT)
