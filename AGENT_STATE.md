# Agent State: SolarMatch Thailand

Covers the installer app on `feat/installer-mobile-app` ([PR #2](https://github.com/gvrshabd/solarmatch-thailand/pull/2)). For the rest of the site, see `README.md`, `ARCHITECTURE.md` and `docs/`.

This repository is public. Keep credentials, real customer data and local account details out of this file.

## Status
PR #2 is open. The last code commit is `e819822`; later commits only add memory files. A second agent is about to review it on `codex/installer-review`. Nothing is merged, deployed, signed or submitted to a store. Production installer mode is off.

## Done and verified
Synthetic accounts only. No call or text was sent.

- **Android 16 emulator:** sign-in, session after restart, Call and return, return after the app is killed, Thai SMS draft, notes on switching apps, Back, keyboard, text at 100 to 200%, offline launch and retry, account deletion. Results per item are in `mobile/README.md`.
- **Android build:** debug APK, 3 unit tests and lint pass.
- **Unit and static:** 754 unit tests and TypeScript pass; ESLint has 0 errors and 15 warnings.
- **Browser suites, all installer specs:** mobile Chromium 116 passed, 17 skipped, 2 failed. iPhone WebKit 114 passed, 2 skipped, 3 failed. Two Pulse failures on each engine need a server on port 3002. The third WebKit failure was a notes test that typed too early. After the test fix it passed 40 of 40 repeats and the notes spec passed 6 of 6 on both engines. The full suites were not rerun after that fix.
- **Opt-in real-database journey:** passes on both engines.

## Partly verified
- **Calendar:** the correct time reached Google Calendar. Its editor needs a signed-in account.
- **TalkBack:** names, roles and states are right. Speech was not checked.
- **Session left out of backup and phone transfer:** configured, but no backup or transfer was run.
- **Duplicate app copy:** reproduced and fixed with an `am start` launch. Not tried from Google Play's Open button.

## Not verified
- Any real phone.
- Anything on iOS. The Swift changes have never been compiled; this needs a Mac with Xcode 26.

## Active bugs
- None reproduced in the installer app. `HANDOFF.md` lists 11 suspected weak spots found by rereading the code; none is confirmed.
- The Cloudflare "Workers Builds: solarmatch-thailand" check fails at once on every commit looked at, including `main`. It targets the production service, so a repaired integration might deploy on push. Not investigated or changed.

## Open decisions
All belong to the owner. Details and priority order are in `mobile/STORE_RELEASE.md`.

- HTTPS release origin and reviewer environment
- Retention period and deletion timeline
- Refund process for unused credits
- Billing classification
- Signing and app identifiers
- Store listing, privacy policy and Thai copy review
- Push notifications (recommended before App Store review)

Last updated: 2026-12-02 04:03 ICT
