# Handoff: SolarMatch Installers

## Current work

Review delivered in [draft PR #3](https://github.com/gvrshabd/solarmatch-thailand/pull/3), `codex/installer-review` into `feat/installer-mobile-app`, based on `08fc544`. Do not merge or deploy. Read `CLAUDE.md`, `AGENT_STATE.md`, `mobile/README.md`, `mobile/STORE_RELEASE.md` and `mobile/review/codex/VERIFICATION.txt`.

Final application source is `3cb324b`. Lint/typecheck and all 776 unit tests passed. All 400 browser cases are covered: Chromium 200 passed; WebKit 199 passed plus one existing service-worker skip. Initial parallel Pulse timing failure is preserved; the complete file passed 38/38 unchanged with one worker. No missing/duplicate cases, weakened assertions/timeouts or new skips. See the report instead of treating this as one uninterrupted green run.

Android build, three unit tests, lint and five instrumentation tests passed. Live emulator checklist and actual 200% Company layouts are separately documented. Final form follow-up verified Thai visit only; English visit and both password cases were not run after two navigation timeouts. No timeout was raised or form submitted. Native session restoration was confirmed after attempt 1 only; attempt 2 reached neither sign-out nor credential entry.

No test servers or emulator remain running. Isolated local safety holds were restored and the fixed clock cleared. Public reports/screenshots contain synthetic data only; raw authentication-bearing traces stay private. Evidence and continuity changes are documentation-only after `3cb324b`.

Claude's review of PR #3 (2026-12-08) found one regression, fixed on this branch in `components/installers/next-step.tsx`: a visit or quote form kept across the installer's own call log or Undo failed on Save with "This enquiry changed". Smaller findings, not fixed and left for the owner or the next pass:
- The visit "Another date" picker has no minimum or maximum, and the server accepts any date.
- Some new Thai SMS wording reads curt ("โทรไม่ติด", "คำขอโซลาร์"; "คำขอติดโซลาร์" is clearer). It still needs a native reviewer.
- When the owner who linked LINE deletes their account while another owner remains, the company's LINE link stays connected. This predates PR #3.

## Original 11 leads: disposition

| Lead | Status and evidence |
| --- | --- |
| 1 Deletion race | Confirmed/fixed: concurrent final-owner SQLite regression. |
| 2 Partial LINE deletion / staff | Confirmed/fixed: rollback fault, last-owner safeguards; no role promotion. |
| 3 Phone clock / Undo | Confirmed/fixed: ±60s browser clock and delayed acknowledgment; server 6001ms rejection retained. |
| 4 Single pending call | Confirmed/fixed: multi-ID storage/selective clearing regression; no customer records cached. |
| 5 HTTP errors | Confirmed/fixed Android: baseline-failing 503 callback instrumentation. iOS unverified. |
| 6 Renderer loop | Confirmed/fixed Android: repeated callback recovery stops; no OS-induced crash claim. |
| 7 Keyboard heuristic | Confirmed/fixed Android API 30+ native IME signal; hardware keyboard/split matrix and other-platform fallback remain unverified. |
| 8 Large-text flag | Confirmed/fixed browser/Android, including live native text-size change. iOS Dynamic Type unverified. |
| 9 Activity recreation | Confirmed/fixed actual Android night-mode change retains drafts. Full window/density matrix unverified. |
| 10 SMS length | Confirmed/fixed shorter bilingual defaults; actual Thai composer: 2 parts, canceled. Thai draft; no carrier billing proof. |
| 11 Session backup | Rejected for exercised local backup: "Backup is not allowed". Physical device transfer remains unverified. |

Additional fixed problems include stale contacts/enquiries, hidden older inbox entries, staff-link races, session/password/draft isolation, revision rebasing, lost foreground notes, focus/subscription races and demonstrated 200% clipping. The report lists severity, failing-before evidence and limitations.

## Next concrete step after the review PR

Complete the interrupted Android English visit and bilingual password checks at actual 200% system text, recording the unresolved navigation-timeout limit. Use a Mac with Xcode 26 to build iOS and reproduce saved-English startup, pageZoom 160% cap and server-error copy. Then run the checklist on real Android/iPhone with spoken readers, poor signal and a signed-in calendar. Physical transfer and hardware-keyboard/split-window behavior need devices. Do not infer iOS correctness from WebKit tests.

Owner decisions remain release/reviewer origin, retention/deletion/refunds, billing classification, signing, disclosures/listing, native Thai approval and push accounts. Do not decide these in engineering.

## Keep these boundaries

No merge, deploy, remote migrations, production config, Workers Builds repair or store submission. No live providers, real homeowner data, credentials or local paths in tracked files. Preserve HTTP-only same-origin sessions, company/consent isolation, withdrawal redaction, three-company cap, notes/workflow revisions, credit/claim rules and server-owned pricing. No customer-record offline cache. Store builds cannot sell credits. Never edit existing migrations or weaken/skip tests to get a pass.

Last updated: 2026-12-08 (ICT)