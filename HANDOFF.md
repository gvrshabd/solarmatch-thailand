# Handoff: SolarMatch Installers

## Next task
Run the 10-item device checklist in `mobile/README.md` on a real Android phone over USB, and record each result beside the emulator results. Two items matter most because the emulator could not finish them: TalkBack by hand (item 8) and the calendar editor on a signed-in phone (item 3). This needs a phone, not an HTTPS origin.

If no phone is available, check on the emulator that a backup and restore leaves the session out, then rerun the full WebKit installer suite.

## Context needed
- Branch `feat/installer-mobile-app`, [PR #2](https://github.com/gvrshabd/solarmatch-thailand/pull/2). Start from `e819822` or later.
- Read `AGENT_STATE.md`, then `mobile/README.md` (how to run it) and `mobile/STORE_RELEASE.md` (blockers).
- Start the compiled local preview from `mobile/README.md`, with a synthetic company from `docs/installer-demo-local.md`. Then:
  1. `adb reverse tcp:3000 tcp:3000`
  2. In `mobile/android`, with JDK 17 and Android SDK 36: `gradlew.bat assembleDebug`
  3. Install the debug APK and open the app from its icon. Back behaves differently when it is launched another way.
- Two Pulse tests on each browser engine fail unless a second server runs on port 3002.
- Android WebView text zoom does not reach CSS container queries. The portal sets `data-large-text` on `<html>` instead.
- `adb shell input` bypasses TalkBack, so test it by hand.

## Then
- iOS: on a Mac with Xcode 26, compile `mobile/ios`, run the checklist in a simulator, then on an iPhone once the owner supplies an HTTPS test origin.
- Once the owner chooses a release origin, set `installerReleaseOrigin` (Android) and `INSTALLER_PORTAL_ORIGIN` (iOS).
- Apply the owner's other decisions in the order listed in `mobile/STORE_RELEASE.md`.

## Don't
- Don't merge, deploy, run remote migrations, change production configuration or submit to a store.
- Don't use real homeowner data, enable live payments or messaging, or add secrets. Use dummy contacts, and cancel before a call or text goes out.
- Don't weaken same-origin HTTP-only sessions, company isolation, withdrawal redaction, the three-company cap, notes conflict protection or the credit and claim rules.
- Don't cache customer records offline. Read commercial values from the server.
- Don't re-enable credit purchases in store builds without the owner's billing decision.
- Don't repair the Workers Builds integration without asking the owner. It points at production.
