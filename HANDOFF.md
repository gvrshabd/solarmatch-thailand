# Handoff: SolarMatch Installers

## Next task
Independent review and improvement of the installer app by a second agent. Review the work from `34a3fd9` to the head of `feat/installer-mobile-app`, reproduce real problems, fix them, and prove each fix. A review alone is not the deliverable.

Work on a new branch, `codex/installer-review`, cut from `feat/installer-mobile-app`. Open a draft pull request into `feat/installer-mobile-app`, so the changes can be read apart from [PR #2](https://github.com/gvrshabd/solarmatch-thailand/pull/2).

## Context needed
- Read `CLAUDE.md` (rules), `AGENT_STATE.md` (what is proven), `mobile/README.md` (run it, device checklist) and `mobile/STORE_RELEASE.md` (blockers).
- The four commits to review: `143b11a`, `41dd158`, `3271c51`, `e819822`. Later commits only add memory files.
- `git diff 34a3fd9..e819822` is the whole change. Riskiest files: `components/installers/next-step.tsx`, `next-step-helpers.ts`, `keyboard.ts`, `portal.tsx`, `lib/installer/account-deletion.ts`, `app/api/installer/portal/route.ts`, `mobile/android/.../InstallerActivity.java`, `mobile/ios/SolarMatch/PortalController.swift`.
- Run it: use the compiled local preview in `mobile/README.md` with a synthetic company from `docs/installer-demo-local.md`. For Android, run `adb reverse tcp:3000 tcp:3000`, then `gradlew.bat assembleDebug testDebugUnitTest lintDebug` in `mobile/android` with JDK 17 and SDK 36. Open the app from its icon.
- Two Pulse tests on each browser engine fail unless a second server runs on port 3002. The full suites were not rerun after the last test fix.
- Android WebView text zoom does not reach CSS container queries, so the portal sets `data-large-text` on `<html>`.
- `adb shell input` bypasses TalkBack.

## Leads
Found by rereading the code. **None is reproduced.** Confirm each before changing anything, and drop the ones that are wrong.

1. **Account deletion race.** The other-members count is read before the batch. Two last members deleting together might both see one other, which would leave a company with no members, still accepting enquiries and not flagged for review.
2. **Account deletion is not one step.** `unlinkLine` runs before the batch. If the batch then fails, LINE is already disconnected and the account still exists. Member roles are not considered when an owner leaves staff behind.
3. **Undo uses the phone's clock.** The server sends `undoExpiresAt` six seconds ahead and the page compares it with `Date.now()`. A phone running more than six seconds fast never shows Undo.
4. **One pending call.** Calling a second enquiry overwrites the first, so “How did the call go?” is lost for the first one.
5. **Server errors look like lost connection.** Android shows “Check your connection” for any main-frame HTTP status of 400 or more.
6. **No crash backoff on Android.** A page that keeps stopping its renderer is reloaded without limit. iOS tracks `lastTermination`; compare the two.
7. **Keyboard check.** The 150px rule keeps the tallest height seen at the current width. Check split screen, a page opened with the keyboard already up, and a hardware keyboard.
8. **Large text flag.** Set once when the portal mounts, so iOS Dynamic Type changes while the app is open may be missed. Only `next-step.css` uses it.
9. **Activity recreation.** `configChanges` omits `uiMode`, `screenLayout` and `density`. Check whether switching dark mode or resizing a split window loses a half-typed visit, quote or text.
10. **SMS length.** The missed-call text is three parts in Thai and two in English. A shorter one may cost installers less. Thai wording needs native review.
11. **Session and backup.** The exclusion from backup and phone transfer is configured but never exercised.

## Then
- Device checklist on a real Android phone over USB. TalkBack by hand and the calendar editor matter most.
- iOS: on a Mac with Xcode 26, compile `mobile/ios` and run the checklist. The Swift has never been compiled.
- Once the owner chooses a release origin, set `installerReleaseOrigin` (Android) and `INSTALLER_PORTAL_ORIGIN` (iOS).
- Apply the owner's other decisions in the order listed in `mobile/STORE_RELEASE.md`.

## Don't
- Don't merge, deploy, run remote migrations, change production configuration or submit to a store.
- Don't use real homeowner data, enable live payments or messaging, or add secrets. Use dummy contacts, and cancel before a call or text goes out.
- Don't weaken same-origin HTTP-only sessions, company isolation, withdrawal redaction, the three-company cap, notes conflict protection or the credit and claim rules.
- Don't cache customer records offline. Read commercial values from the server.
- Don't re-enable credit purchases in store builds without the owner's billing decision.
- Don't loosen a test, raise a timeout or skip a case to get a pass.
- Don't repair the Workers Builds integration without asking the owner. It points at production.
