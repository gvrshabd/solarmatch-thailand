# SolarMatch Thailand

Thai-first residential solar assessment and lead generation, with an installer workspace for web, home screen, Android and iOS.

Read `AGENT_STATE.md` and `HANDOFF.md` before changing code. This repository is public: keep credentials, real customer data and local account details out of every tracked file.

## Stack
Next.js App Router compiled with vinext to one Cloudflare Worker · React 19 · strict TypeScript · D1 · private R2 · Better Auth · Zod · Vitest · Playwright · Android WebView shell (Java) · iOS WKWebView shell (Swift)

Node 22.13+ and pnpm. Import alias `@/*` is the repository root.

## Commands
- `pnpm dev`: local server on port 3000
- `pnpm build`: compile with vinext
- `pnpm lint`, `pnpm typecheck`, `pnpm test`: static checks and unit tests
- `pnpm test:e2e`: Playwright against a running server (`PLAYWRIGHT_BASE_URL`, default `http://localhost:3000`)
- `pnpm db:migrate:local`: apply migrations to local D1
- Installer preview: see `mobile/README.md`. It needs `INSTALLER_LOCAL_TEST=true` and an isolated local store.
- Android, in `mobile/android` with JDK 17 and SDK 36: `gradlew.bat assembleDebug testDebugUnitTest lintDebug`

`pnpm run deploy` and `pnpm db:migrate:remote` act on production. Don't run them without the owner's explicit go-ahead.

## Layout
- `app/`: routes. Thai at the root, English under `/en`; `/installers/app` is the installer workspace (`?lang=en` for English); `/admin` is private.
- `app/api/`: `installer`, `installer-auth`, `leads`, `assessment`, `phone-verification`, `public`, `service-status`
- `components/`: `installers` is the workspace; the rest covers the homeowner site and admin
- `lib/installer/`: accounts, enquiries, deliveries, credits and payments, privacy, jobs, LINE
- `lib/calculator/`: the solar estimate. Method in `docs/CALCULATOR_METHOD.md`.
- `lib/server/`: security, runtime, releases
- `config/`: copy, tariffs, assumptions, feature flags
- `migrations/`: numbered D1 migrations
- `mobile/`: Android and iOS shells, `README.md` (run and device checklist), `STORE_RELEASE.md` (store blockers)
- `worker.ts`: Worker entry. `staging/`: protected staging.
- `tests/unit/`, `tests/e2e/`
- `docs/`: many files are dated history. Check the date before relying on one. `ARCHITECTURE.md` (1 September 2026) predates the installer platform.

## Rules
- **Production:** merging, deploying, remote migrations, production configuration, live payments or messaging, and store submission each need the owner's explicit go-ahead. Features fail closed, and provider modes stay `off`.
- **Other projects:** never touch Milly's repository, Worker, bindings, storage or Access settings. Never create duplicate D1, R2, Access or Worker resources.
- **Data:** synthetic data only in local and test work. No PII in URLs, analytics, error bodies or logs. Declining contact never blocks a homeowner's result.
- **Server authority:** the server decides eligibility, score, consent and commercial values. Clients never set prices or credit costs.
- **Sessions:** same origin, HTTP-only cookies. State-changing admin requests need verified Access identity, same origin and a CSRF token.
- **Installer isolation:** a company sees only its own consented enquiries. Keep withdrawal redaction, the three-company cap (`recipient_limit`, enforced by triggers in `migrations/0006_installer_platform.sql` and in `lib/installer/deliveries.ts`), revision checks on workflow and notes, and the credit and claim rules.
- **Offline:** never cache customer records, documents or API responses. The installer service worker only serves a generic offline page.
- **Store builds:** they show credits but never sell them, until the owner decides on billing.
- **Mobile shells:** load the first-party origin only. Release builds require the owner's HTTPS origin.
- **Migrations:** add a new numbered file. Never edit one already applied.
- **UI:** mobile first, Thai and English together, readable at 200% text, respects `prefers-reduced-motion`. New Thai copy is a draft until a native reviewer approves it.
- **Verification:** check UI changes in a browser or emulator before calling them done. Report device, emulator, browser and mock results separately.
- **Secrets:** only in ignored local files or Cloudflare secrets.
