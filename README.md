# JalSuraksha Nepal

**Know the Risk. Find Safety. Get Help.**

A flood emergency response and evacuation platform for Nepal. It turns flood
warnings and community reports into coordinated action: citizens see their risk,
get a hazard-aware route to a shelter with space and can send an SOS without an
account. Emergency operators triage and dispatch from a live operations centre,
and rescue teams update their mission status in real time.

> **Pilot.** River levels and rainfall come from official Department of
> Hydrology and Meteorology (DHM) gauges through the government BIPAD portal,
> and gauges above warning or danger level raise alerts automatically. Shelters,
> rescue teams and the road network are still illustrative pilot data for the
> Narayani basin (Chitwan), and a labelled simulation can be switched on for
> drills. Risk scores are transparent, rule-based decision support, and the
> forecasts shown are model output. A real deployment needs an official data
> agreement with DHM and emergency-response partnerships.

![Operations centre](docs/screenshots/operations-dashboard.png)

---

## Contents

- [The problem](#the-problem)
- [The solution](#the-solution)
- [Screenshots](#screenshots)
- [Features](#features)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started) (installation, environment variables, Supabase, database, demo accounts)
- [Development, testing and build](#development-testing-and-build)
- [Google sign-in](#google-sign-in)
- [Android app](#android-app)
- [iOS app](#ios-app)
- [Deployment](#deployment)
- [Hackathon demo scenario](#hackathon-demo-scenario)
- [Security considerations](#security-considerations)
- [Limitations](#limitations)
- [Future improvements](#future-improvements)

## The problem

Every monsoon, riverine and flash floods in the Terai and inner-Terai basins
(Narayani, Koshi, Karnali, Rapti, Bagmati) displace thousands of households.
Warnings exist, **but a warning alone does not coordinate evacuation and
rescue**:

- Citizens hear "the river is rising" but not *which road is still passable*
  or *which shelter still has space*.
- Requests for help arrive as phone calls and social-media posts. They are
  unstructured and nobody ranks them.
- Operators lack one live picture of incidents, teams and shelters.
- Rescue teams get assignments by phone, and their status never flows back to
  the person waiting.

## The solution

One web platform with three connected workspaces sharing one live database:

| | Citizen app (mobile) | Operations centre (desktop) | Rescue console (tablet/phone) |
|---|---|---|---|
| **Know the Risk** | Risk status with a "why is this area high risk?" breakdown, alerts, live map | Risk areas and hazards on the command map | — |
| **Find Safety** | Nearest shelter with space, hazard-aware route that re-routes live | Shelter occupancy management | — |
| **Get Help** | One-tap SOS without an account, live status timeline | Prioritised queue, assign team, override priority, resolve | Mission details, Accept → En Route → Arrived → Completed |

Every status change reaches the other two screens within about a second
through Supabase Realtime.

## Screenshots

| Citizen home | "Why is this area high risk?" | Safe route | Route updated (bridge flooded) |
|---|---|---|---|
| ![](docs/screenshots/citizen-home.png) | ![](docs/screenshots/risk-explanation.png) | ![](docs/screenshots/route-normal.png) | ![](docs/screenshots/route-updated.png) |

| SOS form | Live SOS tracking |
|---|---|
| ![](docs/screenshots/sos-form.png) | ![](docs/screenshots/sos-tracking.png) |

| Assign rescue team | Incident detail |
|---|---|
| ![](docs/screenshots/assign-team.png) | ![](docs/screenshots/incident-detail.png) |

| Rescue console | Presentation mode |
|---|---|
| ![](docs/screenshots/rescue-console.png) | ![](docs/screenshots/presentation-mode.png) |

> The screenshots were captured in a sandbox with no internet access, so
> OpenStreetMap tiles are blank; overlays, markers and routes are real. With
> internet access the map shows streets underneath.

## Features

**Citizen (mobile-first, bottom navigation Home · Map · SOS · Report · Profile)**
- **English and Nepali (नेपाली)**: one tap in the header switches every citizen screen, the sign-in page and the landing page; the choice is remembered, and the phone's language is the default. Lock-screen push titles and automatic gauge alerts carry both languages
- Risk status for your location (or the highest-risk area), with a transparent score breakdown
- **Coming days (forecast)**: rain for the next 24–48 h (Open-Meteo) and the 7-day river-flow outlook at the nearest DHM gauge (GloFAS, Copernicus), clearly labelled as model forecasts
- Alerts with severity labels and an explicit source (DHM gauge, control centre, or a labelled simulation)
- **Flood alert alarm**: a full-screen alert with a loud looping siren and vibration that rings until it is closed. It rings again if the same alert escalates (e.g. a river gauge goes from WARNING to DANGER). It also rings on the landing page, the sign-in page and the rescue console, and restarts when the phone is unlocked. While it plays, the alert shows on the lock screen's media controls
- **No confirmation where the browser allows sound**: the app checks silently whether it may play sound (installed apps on Android usually can). If the siren is blocked, a system notification with the phone's alert sound is shown instead
- **Offline GPS tracking during an SOS**: GPS needs no internet, so the phone keeps recording its position without signal. The latest position is sent with its real time as soon as a connection returns. On Android Chrome, Background Sync does this even after the tab is closed. The screen is kept on while location is shared
- **Lock-screen alerts (Web Push)**: urgent alerts re-ring the notification every 8 s (up to 4 times) until opened or dismissed. They also wake a page left open so its siren starts. Lost or rotated subscriptions are restored automatically
- River level against warning/danger thresholds, plus 24 h rainfall
- Live Leaflet/OpenStreetMap map: risk areas, shelters, hospitals, hazards, legend and layer toggles, marker popups with *Confirm* and *Avoid route* actions
- **Find safe route**: nearest shelter with space, avoiding flooded roads, landslides and blocked bridges; the "ROUTE UPDATED" banner appears when a new hazard blocks the current route
- **Emergency SOS without an account**: GPS, phone, people, children, elderly, injury, situation, notes and a photo. You get a reference number (`SOS-NEP-####`), a priority recommendation and a realtime timeline, and can mark yourself safe
- Community hazard reports with photos, confirmations and grouping of nearby duplicates
- Family safety status: SAFE / EVACUATED / NEED HELP
- PWA: installable, offline mode with last-sync time, cached shelters, alerts, emergency numbers and safety tips

**Emergency operators**
- KPIs: active SOS, critical incidents, teams available, people assisted, active shelters, open hazards
- Large live map and a queue you can filter (critical / high / unassigned / assigned / completed) and sort (priority / time / location)
- Incident detail: vulnerability, priority factors, contact, photo, incident log. Opening an incident acknowledges it automatically
- Automatic dispatch, with an on/off switch: each new SOS gets the nearest available team that has a rescuer signed up, and the next team if nobody accepts in 5 minutes. The dashboard says when an SOS still needs an operator
- Assign rescue team (sorted by availability and distance), change priority (with a logged reason), mark resolved
- Shelter occupancy and supplies, hazard review (verify/resolve/reject), team roster, alert publishing
- Analytics: SOS per hour by priority, shelter occupancy, median dispatch → arrival time
- Admin: user role management
- **Data-feed warning**: a red banner when the DHM river feed keeps failing, has not updated for 45 minutes, or no gauge has reported recently, so staff know risk levels may be out of date

**Rescue teams**
- Current mission, map, people and vulnerability, description, call and navigate buttons
- Status buttons: **Accept Mission → En Route → Arrived → Rescue In Progress → Completed**, plus *Return to queue*
- Availability toggle; new missions arrive instantly with a vibration alert

**Presentation mode:** a 14-step demo script that ticks steps off from live data, a *Flood the bridge* control and a one-click *Reset demo data*.

## Architecture

```
Browser: citizen phone · operator desktop · rescue tablet
   │  React Server Components + Client Components
   │  supabase-js ── Realtime websocket (RLS-filtered per user) ─────────────┐
   ▼                                                                         │
Next.js 16 (Vercel)                                                          │
   ├─ proxy.ts        refresh auth cookie, optimistic sign-in gating         │
   ├─ Server Components  read data as the signed-in user (RLS applies)       │
   ├─ Server Actions  mutations → Postgres workflow functions (role-checked) │
   └─ Route handlers  /api/sos (guest SOS) · /api/sos/track · /api/uploads   │
                      /api/public/snapshot · /api/demo · /api/sms/inbound    │
   ▼                                                                         │
Supabase: Postgres + RLS + SECURITY DEFINER workflow functions ──────────────┘
          Auth (phone OTP, email, anonymous) · Storage · Realtime
```

Key decisions:

- **Workflow logic lives in Postgres.** `assign_rescue_team`, `update_assignment_status`,
  `set_sos_priority_override`, `resolve_sos` and the others check the caller's role
  (read from `profiles`), validate state transitions, update related rows and
  write the audit log atomically. The UI can't put an incident into an invalid state.
- **Guest SOS.** The browser silently creates an anonymous Supabase session so
  the person receives realtime updates for their own SOS. A secret tracking
  token is the fallback, with polling every 6 s.
- **Transparent engines.** `lib/risk-engine` and `lib/routing` are pure,
  unit-tested TypeScript with configurable weights and rules.
- **One dataset for seed and reset.** `lib/demo/dataset.ts` generates
  `supabase/seed.sql` and also powers the in-app *Reset demo data*, so the two
  can't drift apart.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`PROJECT_SPEC.md`](PROJECT_SPEC.md) (the source of truth).

### Project structure

```
app/            routes: citizen/, dashboard/, rescue/, auth/, api/, offline/
components/     alerts/ dashboard/ map/ rescue/ shelter/ sos/ shared/ ui/ (shadcn-style)
lib/            auth/ supabase/ risk-engine/ routing/ validation/ utilities/ services/ demo/
types/          generated database types + domain types
supabase/       config.toml, migrations/, seed.sql (generated), tests/ (pgTAP)
scripts/        create-demo-users.ts, generate-seed.ts, generate-icons.mjs, generate-marker-icons.mjs
tests/          Vitest unit tests
docs/           architecture, demo script, deployment, screenshots
```

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS v4 ·
shadcn/ui-style components on Radix · Lucide · Supabase (PostgreSQL, Auth,
Realtime, Storage) · Leaflet + react-leaflet + OpenStreetMap · Recharts · Zod ·
React Hook Form · Vitest · pgTAP · Vercel.

## Getting started

### Prerequisites

- Node.js 20.9+ (22 recommended) and npm
- Docker, if you want to run Supabase locally (recommended), **or** a hosted Supabase project

### 1. Installation

```bash
git clone <your-repo-url> jalsuraksha && cd jalsuraksha
npm install
cp .env.example .env.local
```

### 2. Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | Publishable key (`sb_publishable_…`) or the legacy anon key (`NEXT_PUBLIC_SUPABASE_ANON_KEY` also works) |
| `SUPABASE_SECRET_KEY` | **server only** | Secret key (`sb_secret_…`) or the legacy service-role key (`SUPABASE_SERVICE_ROLE_KEY` also works). Used for guest SOS intake, uploads and demo tools |
| `NEXT_PUBLIC_DEMO_MODE` | browser + server | `true` enables demo-account buttons, scenario controls and the simulated citizen location |
| `DEMO_ACCOUNT_PASSWORD` | **server only** | Shared password for the four demo accounts (8+ characters) |
| `SMS_GATEWAY_SECRET` | **server only** | Enables the future SMS inbound endpoint. Leave empty to keep it disabled |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | browser + server | Web Push public key for lock-screen flood alerts (`npx web-push generate-vapid-keys`). Empty disables push |
| `VAPID_PRIVATE_KEY` | **server only** | The matching Web Push private key |
| `VAPID_SUBJECT` | **server only** | Contact for push services: the site URL or a `mailto:` address |
| `FIREBASE_SERVICE_ACCOUNT` | **server only** | Firebase service-account JSON (one line) for the lock-screen siren in the Android and iOS apps. See [Android app](#android-app) and [iOS app](#ios-app) |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | **server only** | Optional Upstash Redis for rate limits shared by all server instances (Vercel's `KV_REST_API_URL` / `KV_REST_API_TOKEN` also work). Without it, limits are per instance |

The secret key and the demo password are never sent to the browser.

### 3. Supabase setup

**Option A: local (Docker)**

```bash
npm run db:start      # starts Postgres, Auth, Realtime, Storage; applies migrations + seed
npx supabase status   # copy API URL, publishable key and secret key into .env.local
```

The local config (`supabase/config.toml`) already enables anonymous sign-ins
(guest SOS) and the demo phone numbers `9800000001` / `9800000002`, which use
OTP code `123456` without sending an SMS.

**Phone sign-in with any number.** Supabase hands each login code to the app
(`/api/auth/send-sms`, the "Send SMS" auth hook). In development with no
Twilio keys, the code is printed in the terminal running `npm run dev`
(`[dev-sms] Login code for +977…: 123456`), so any real number can sign in
locally without a paid provider. Put `TWILIO_*` values in `.env.local` to send
real SMS instead (setup: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)). Production
builds never print codes. Generate a hook secret
(`echo "v1,whsec_$(openssl rand -base64 32)"`) and set it as
`SEND_SMS_HOOK_SECRET` in **both** `.env.local` and `supabase/.env.local`
(both git-ignored; `supabase/config.toml` reads the latter) before
`npm run db:start`. The dev server must run on port 3000, where Supabase calls it.

**Option B: hosted Supabase**: see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md#1-supabase). In brief:

1. Create a project, then `npx supabase link --project-ref <ref>` and `npx supabase db push`.
2. Load the demo data: paste `supabase/seed.sql` into the SQL editor (or `psql "$DB_URL" -f supabase/seed.sql`).
3. Authentication → Sign In / Providers: enable **Anonymous sign-ins**, and enable **Phone** with an SMS provider. Add test number `9779800000001` with code `123456`.

### 4. Database setup

Migrations in `supabase/migrations/`:

| Migration | Contents |
|---|---|
| `…01_core_schema.sql` | enums, 10 tables, indexes, `updated_at` + audit triggers, SOS reference sequence, profile-on-signup trigger |
| `…02_rls.sql` | role helpers, profile privilege guard, RLS policies on every table |
| `…03_workflows.sql` | acknowledge / assign / status / override / resolve / cancel functions |
| `…04_realtime_storage.sql` | realtime publication, `sos-photos` (private) and `hazard-photos` (public) buckets |
| `…05_guest_sos.sql` | token-based "I am safe now" for guests |
| `…06_hardening.sql` | anonymous sessions can't post/confirm hazards; deadlock-free lock order; dispatch conflict guard |
| `…07_visibility_broadcast.sql` | broadcast `{table, id}` when an alert is withdrawn, a shelter closed or a hazard rejected, so citizen screens drop it live |
| `…08_no_self_confirmation.sql` | reporters cannot confirm their own hazard report |
| `…09_citizen_updates.sql` | family safety changes stream live to staff; missions closed by a citizen marking safe are labelled for the rescue team |
| `…10_real_data.sql` | live DHM stations/readings, data mode setting, gauge-linked alerts, facilities, ward boundaries, shelter verification/provenance |
| `20261229000016_auto_dispatch.sql` | automatic dispatch: picks teams, passes on unanswered missions, on/off setting |
| `…11_team_locations.sql` | live rescue team positions, visible only to staff, the team and the citizen it is rescuing |

Useful commands:

```bash
npm run db:reset            # re-apply migrations + seed locally
npm run db:types            # regenerate types/database.types.ts
npm run db:seed:generate    # regenerate supabase/seed.sql from lib/demo/dataset.ts
npm run db:test             # pgTAP security & workflow tests
```

### 5. Real data (live rivers, reference data, real-road routing)

```bash
npm run data:import        # wards, hospitals/health facilities, helipads, fire stations, candidate shelters (~20 s)
npm run routing:download   # Nepal OpenStreetMap extract (~400 MB)
npm run routing:up         # self-hosted Valhalla; first start builds tiles, then serves :8002
```

Set `VALHALLA_URL=http://localhost:8002` in `.env.local`. Without Docker, use
the free public FOSSGIS server instead: `VALHALLA_URL=https://valhalla1.openstreetmap.de`
(fair use only — fine for demos; self-host for real deployments). Live DHM river and
rain readings sync automatically (every 10 minutes while the app is used;
**Dashboard → Data sources → Sync now** forces it). Without Valhalla the app
uses its offline demo road network and labels routes approximate. Everything
about sources, freshness rules, automatic alerts, scheduling and shelter
verification: [`docs/REAL_DATA.md`](docs/REAL_DATA.md).

### 6. Demo accounts

```bash
npm run demo:users   # creates/updates 4 accounts using DEMO_ACCOUNT_PASSWORD
```

| Account | Email | Role |
|---|---|---|
| Citizen Demo | `citizen@demo.jalsuraksha.np` (phone `+977 9800000001`) | citizen |
| Operator Demo | `operator@demo.jalsuraksha.np` | operator |
| Rescue Team Demo | `rescue@demo.jalsuraksha.np` | rescue (Team R-03) |
| Admin Demo | `admin@demo.jalsuraksha.np` | admin |

On `/auth/login`, the **Hackathon demo accounts** buttons sign in on the server
with the password from the environment. The password never appears in client
code. The script is idempotent, so you can run it again to reset passwords or
roles. Roles are assigned with the service key; users can't change their own role.

## Development, testing and build

```bash
npm run dev         # http://localhost:3000
npm run lint        # ESLint
npm run typecheck   # route types + tsc
npm test            # Vitest unit tests
npm run db:test     # pgTAP database tests (needs local Supabase)
npm run build       # production build
npm run check       # lint + typecheck + test + build
```

`next dev` only serves its client scripts to `localhost` and the hosts listed
in `allowedDevOrigins` (`next.config.ts`: `127.0.0.1`, `192.168.*.*`,
`10.*.*.*`, so you can test on a phone over Wi‑Fi). On any other host the page
renders but never hydrates, so no button works; add that host there. The
service worker (offline mode) is only registered in production builds
(`npm run build && npm start`).

Test coverage:
- **Unit (Vitest, 132 tests):** flood risk engine, SOS priority engine, routing (including the demo re-route), Valhalla routing (polyline decoding, hazard exclusion, blocked baseline), live DHM readings (freshness, station selection, stale "above danger" handling, gauge alerts), reference-data import (de-duplication, ward ring assembly), incident state machines, role authorization, input validation, upload magic bytes, SMS parser and delivery, ops metrics, OTP error mapping.
- **Database (pgTAP, 85 tests):** automatic dispatch rules, team-position privacy, data-mode and live-reading write protection, facilities admin-only, closed-until-capacity shelters, RLS isolation between citizens, anonymous/guest-session limits, role-escalation guard, workflow authorization and transitions, no double-booking of teams, dispatch conflicts between operators, no self-confirmation of hazards, visibility broadcast triggers.
- **End to end (scripted with Playwright during development, not committed):** the full 14-step scenario across three browsers; phone OTP; GPS denied + no anonymous auth; operator connection drop and recovery. An axe WCAG 2 A/AA audit passes on all 18 screens, with no horizontal overflow at 360 px.

## Google sign-in

Citizens and rescue teams can sign in with Google on the website and in both apps. The button appears once Google is enabled in Supabase:

1. **Google Cloud Console** → *APIs & Services*: set up the OAuth consent screen (External, then **Publish**; while it is in *Testing* only listed test users can sign in). Create an **OAuth client ID** of type **Web application** with the authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`. The same web client serves the Android and iOS apps.
2. **Supabase** → *Authentication → Sign In / Providers → Google*: enable it and paste the client ID and secret. Keep **Confirm email** on under *Email*, so nobody can pre-register someone else's Gmail address.
3. **Supabase** → *Authentication → URL Configuration*: set the site URL to `https://jalsuraksha-nepal.vercel.app` and add both redirect URLs: `https://jalsuraksha-nepal.vercel.app/auth/callback` and `https://jalsuraksha-nepal.vercel.app/auth/app-return`.
4. Apply the database migrations (`npm run db:push`); `20261224000015_rescue_open_sos.sql` gives rescue teams the list of all open SOS.

**Approve a rescuer:** they sign in once with Google (everyone starts as a citizen). An admin then opens *Users & roles* on the website, finds their email, sets the role to **Rescue Team** and picks their team. The rescue portal opens the next time they open the app.

The apps contain the citizen and rescue portals; the operations dashboard is website-only. Apps installed before this feature must be updated once to sign in with Google.

## Android app

`android/` is a [Capacitor](https://capacitorjs.com) app that loads the live website, so the web app and the Android app share one codebase. Every page works in both. On top of the website the app adds:

- **Siren with the phone locked:** flood alerts arrive through Firebase Cloud Messaging on a "Flood alarms" notification channel. The siren plays on the *alarm* volume, with vibration and full text on the lock screen, and high and danger alerts repeat it until someone presses *Stop siren*, opens or dismisses the alert, or five minutes pass (`FloodAlarmService.java`, `FloodAlarm.java`). Android blocks this only after a *Force stop* in the phone's settings, until the app is opened again.
- **SOS location in the background:** a foreground service keeps sending the caller's GPS with the screen locked or the app in the background, and shows an Android notification while it runs.
- **No tap needed for the in-app siren** (the app's WebView allows sound).
- **Phone setup checklist** (profile page, and the home screen while something needs fixing): checks that notifications are allowed, the "Flood alarms" channel is loud and battery optimisation is off, opens the right Android settings screen for each, and gives the extra step Xiaomi, OPPO/realme, vivo, Huawei and Samsung phones need.

**Get the APK:** the *Android app* GitHub Actions workflow builds `app-debug.apk` on every change to the app. Download it from the run's artifacts and install it on the phone (allow "install unknown apps"). To build locally you need Android Studio, Node 24 and Java 21:

```bash
npx cap sync android && cd android && ./gradlew assembleDebug
```

**Turn on lock-screen siren alerts (Firebase, one-time):**
1. Create a Firebase project and add an Android app with package name `np.jalsuraksha.app`.
2. Save its `google-services.json` as the repository secret `GOOGLE_SERVICES_JSON` (GitHub → Settings → Secrets and variables → Actions). The workflow builds it into the app.
3. In Firebase → Project settings → Service accounts, generate a private key. Set the JSON as `FIREBASE_SERVICE_ACCOUNT` in Vercel (production and preview).

**Signed release build (installs over older versions; needed for the Play Store), one-time:**
1. Create a signing key on your own computer (Java's `keytool`), and keep the file and passwords somewhere safe: every future update must be signed with the same key.

   ```bash
   keytool -genkeypair -v -keystore jalsuraksha-release.keystore -alias jalsuraksha -keyalg RSA -keysize 4096 -validity 10000
   ```

2. Add four repository secrets (GitHub → Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_BASE64` (the output of `base64 -w0 jalsuraksha-release.keystore`; on macOS `base64 -i jalsuraksha-release.keystore`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` (`jalsuraksha`) and, if different from the keystore password, `ANDROID_KEY_PASSWORD`.
3. Run the *Android app* workflow. It then uploads `jalsuraksha-android-release` with `app-release.apk` (install directly) and `app-release.aab` (upload to Google Play Console). Each run gets a higher version code, so updates install without uninstalling.

The first signed build cannot install over a debug build: uninstall the debug app once. For the Play Store you also need a Google Play developer account, a privacy policy URL (the app uses location and notifications) and the store listing; enrolling in Play App Signing is recommended.

Without Firebase the app still builds and works, using the in-app siren and background location only. Set `CAP_SERVER_URL` (or the workflow's *server_url* input) to point the app at a preview deployment. After changing the icon or the siren, run `npm run native:assets` (writes the Android and iOS icons and siren).

## iOS app

`ios/` is the same [Capacitor](https://capacitorjs.com) app for iPhone and iPad: it loads the live website, so all three (web, Android, iOS) share one codebase. On top of the website it adds:

- **Siren with the phone locked:** urgent flood alerts (high, danger) arrive through Firebase Cloud Messaging and Apple Push as *Time Sensitive* notifications that play a 29.5-second siren from the app. They break through Focus modes and notification summaries.
- **SOS location in the background:** location keeps going to rescuers with the screen locked (iOS shows a blue location indicator).
- **In-app siren without a tap,** and audible even with the ring/silent switch on silent while the app is open.
- **Phone setup card** (profile page): checks notifications, opens the app's settings, and explains the iPhone settings apps can't read.

Push uses `@capacitor-firebase/messaging` on iOS (it turns the Apple token into an FCM token, so the server sends to both platforms the same way) and `@capacitor/push-notifications` on Android. `capacitor.config.ts` keeps each platform to its own plugin.

**What you need:** for lock-screen alarms and easy installs, an [Apple Developer Program](https://developer.apple.com/programs/) membership (USD 99/year): iPhones then install the app through TestFlight or the App Store. For testing, a free Apple ID can sideload the unsigned build (below), with limits.

**Install without a paid account (free Apple ID, for testing):** every run of the *iOS app* workflow also uploads `jalsuraksha-ios-unsigned-ipa`.
1. On the iPhone: Settings → Privacy & Security → **Developer Mode** → on (the phone restarts; confirm). If the switch is missing, it appears after the first sideload attempt.
2. On a Windows PC or Mac, install [Sideloadly](https://sideloadly.io) (on Windows also install iTunes and iCloud from Apple's website, not the Microsoft Store). Connect the iPhone with a cable and tap *Trust*.
3. Download and unzip the artifact, drag `JalSuraksha-unsigned.ipa` into Sideloadly, enter your Apple ID, and press Start.
4. On the iPhone: Settings → General → VPN & Device Management → your Apple ID → **Trust**. Open JalSuraksha.

With a free Apple ID the app stops opening after **7 days** (sideload it again), and at most 3 sideloaded apps can be installed. Apple doesn't give free accounts **push notifications**, so this version uses the *flood watch* instead.

**Flood watch (closed-app siren without Apple push):** turn it on in the app under *Phone setup* (home screen or profile page) and allow notifications and location. The app then stays running in the background, asks `/api/public/alerts` every 10 seconds, and rings the siren itself for up to three minutes, even with the silent switch on. It turns the volume up to full while it rings and back afterwards (not with headphones connected). `Library/Caches/floodwatch.log` in the app's container on the phone records each check and siren, to find out why an alarm did or did not ring. Limits:
- It works with the app in the background or the phone locked, but **not after swiping the app away** in the app switcher. iPhone stops the app then; it tries to show a "Flood alarm is OFF" notification, and one also appears after 30 minutes without contact.
- iPhone only keeps apps running like this through location access, so the location indicator shows and battery use is higher. The position is not read or sent.
- It is meant for testing and demos. Builds with Apple push (paid account, below) don't use it and ring even after the app is swiped away.

**Build and install on iPhones (TestFlight), one-time setup:**
1. In [App Store Connect](https://appstoreconnect.apple.com) → Apps → **+** → New App: platform iOS, name *JalSuraksha*, bundle ID `np.jalsuraksha.app` (register it under Certificates, Identifiers & Profiles → Identifiers if it is not offered; tick *Push Notifications* and *Time Sensitive Notifications*), SKU `jalsuraksha`.
2. App Store Connect → Users and Access → Integrations → App Store Connect API → **Generate API Key** with the **Admin** role (needed for automatic signing). Download the `.p8` file (only possible once).
3. Add four repository secrets (GitHub → Settings → Secrets and variables → Actions): `APP_STORE_CONNECT_KEY_P8` (the whole `.p8` file), `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID` (shown above the keys list) and `IOS_TEAM_ID` (Membership details on developer.apple.com).
4. Run the *iOS app* workflow (Actions → iOS app → Run workflow). It signs the app automatically and uploads it to App Store Connect. After Apple's processing (usually 5–30 minutes) the build appears in TestFlight: add testers there, and they install it with Apple's TestFlight app.

Without those secrets the workflow still compiles the app for the iOS Simulator on every change (artifact `jalsuraksha-ios-simulator`), which checks that it builds.

**Turn on lock-screen siren alerts (Firebase, one-time):**
1. In the same Firebase project as the Android app, add an iOS app with bundle ID `np.jalsuraksha.app` and download `GoogleService-Info.plist`. Save its contents as the repository secret `GOOGLE_SERVICE_INFO_PLIST`.
2. On developer.apple.com → Certificates, Identifiers & Profiles → Keys, create a key with **Apple Push Notifications service (APNs)** and download the `.p8`. In Firebase → Project settings → Cloud Messaging → Apple app configuration, upload it as the APNs authentication key, with its Key ID and your Team ID.
3. `FIREBASE_SERVICE_ACCOUNT` in Vercel is shared with Android; nothing else to set on the server.

To build locally you need a Mac with Xcode 16 or later and Node 24: `npx cap sync ios && npx cap open ios`, then pick your team under Signing & Capabilities and run on a connected iPhone.

**iPhone limits:** notification sounds follow the ring/silent switch, so a phone on silent shows the alarm without the siren. Apple's *Critical Alerts* (which ring on silent) need a special entitlement that Apple grants to approved public-safety apps; apply at developer.apple.com/contact/request/notifications-critical-alerts-entitlement once the app is in use with the municipality. A notification sound plays once (up to 30 seconds); it does not repeat like Android's.

## Deployment

Vercel + hosted Supabase. The step-by-step guide is in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Short version:

1. Set up the hosted Supabase project (migrations, seed, auth settings).
2. Import the repo in Vercel, add the environment variables above, and deploy.
3. Add the Vercel URL to Supabase **Auth → URL configuration**.
4. Run `npm run demo:users` locally with the hosted keys in `.env.local`.

## Hackathon demo scenario

The full script with talking points is in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).
Open three windows: citizen (phone-sized), operator and rescue (private window).
**Presentation mode** (`/dashboard/demo`) ticks off steps 4–14 from live data
as you go (steps 1–3 are just screens to show).

1. Citizen opens the app: **FLOOD DANGER 84**, Narayani Riverside.
2. Opens the live map.
3. **Find safe route**: Balkumari Evacuation Centre via the Riverside Link Bridge.
4. Presenter floods the bridge: **ROUTE UPDATED**, new route via Pulchowk.
5. **Emergency SOS**, then "Fill demo scenario": 5 people, 2 children, 1 elderly, injured, water rising rapidly.
6. SOS gets **CRITICAL** (score 71, every factor shown).
7. The operations centre receives it instantly (toast + NEW card).
8. The operator opens the incident, which acknowledges it automatically.
9. The operator assigns **Rescue Team R-03**. (Switch **Automatic dispatch** off first to show this step by hand; when on, the nearest team is sent by itself.)
10. The rescue console receives the mission.
11. The rescue team taps **Accept Mission → En Route**.
12. The citizen sees **"Rescue Team R-03 dispatched"**.
13. The rescue team marks **Arrived → Completed**.
14. The analytics update (people assisted, teams available, charts).

### Pre-demo checklist (5 minutes before judging)

1. Open `/dashboard/demo` as Operator Demo and press **Reset demo data**.
2. Check that **System check** says **Ready to present** (env, database, demo data, R-03 available, demo accounts).
3. Open the three windows. The header pill should say **LIVE** on the operator screen.
4. In the citizen window tap **Use demo location** (the app starts on real GPS) and check the chip shows "Riverside Tole … (demo location)".
5. If the venue Wi-Fi blocks OpenStreetMap, the map shows a "Street map unavailable" label; overlays and routes still work.

`GET /api/health` returns `{ ok }` publicly (for uptime monitors) and the detailed checklist to signed-in staff.

## Security considerations

- **Row Level Security on every table**, default deny. Anonymous visitors can
  read only active alerts, risk zones, open shelters and hazard reports.
- **SOS privacy:** people can read only their own SOS. Operators read all
  SOS, and a rescue team reads only incidents assigned to it. No client can
  insert or update SOS rows directly: intake goes through `/api/sos` (Zod-validated,
  rate-limited, duplicate-protected), and changes go through role-checked database functions.
- **Roles come from the database.** A trigger blocks role or team changes
  unless an admin makes them. Client-supplied role values are ignored, and the
  tests cover this.
- **Secrets stay on the server:** `lib/supabase/admin.ts` imports `server-only`,
  and a build scan confirmed no secret keys in client bundles.
- **Uploads:** JPEG/PNG/WebP only, 5 MB maximum, checked by magic bytes rather than the file
  extension, with random server-generated names. SOS photos sit in a private bucket and
  staff view them through 30-minute signed URLs. Hazard photo URLs must point at our own bucket.
- **Safe errors:** database errors are mapped to friendly messages and logged
  server-side. Redirect targets are checked to stop open redirects.
- **Headers:** `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy` and a `Permissions-Policy` limiting geolocation and camera to the app itself.
- **Demo tools:** `/api/demo` is disabled unless `NEXT_PUBLIC_DEMO_MODE=true`,
  and the full reset requires an operator. **Set demo mode to `false` for any real deployment.**
- **Guest sessions** (anonymous auth) can only own their SOS. The database
  refuses hazard reports and confirmations from them, so nobody can mint
  sessions to fake a blocked bridge.
- **Concurrency:** workflow functions lock rows in a fixed order (no
  deadlocks), and a second operator with a stale screen gets a clear
  "changed by another operator" message instead of silently overwriting a dispatch.
- Rate limits are shared across server instances when Upstash Redis is configured,
  and per instance otherwise. If Redis is unreachable the limiter falls back to
  per-instance counting and never blocks a request because of the outage. Guest
  SOS limits are generous per IP because mobile carriers share IPs.

## Limitations

- **River and rain data depend on the BIPAD portal.** There is no formal data agreement with DHM yet, so the feed can stop or change without notice; staff see a warning when it does, and `/api/health` reports it (`feed`) for uptime monitors.
- **Forecasts are model output.** GloFAS river flow is on a ~5 km grid and can miss small rivers; neither forecast raises alerts on its own.
- **The Nepali text needs review by a native speaker** before wide release. Staff screens are English only.
- The risk score is **rule-based decision support**. It is not a flood prediction and not machine learning.
- Routing uses a **simplified demo road network around Bharatpur**. It doesn't
  guarantee physical safety: *"Route guidance is decision support. Follow official emergency instructions."*
  The external "Start navigation" link uses OpenStreetMap routing, which doesn't know about reported hazards.
- Locations are approximate. Shelter and team names are illustrative and phone numbers are fake.
- Real SMS login codes need Twilio credentials (`TWILIO_*`); without them, development prints codes to the dev terminal and production refuses honestly. Test numbers always work.
- No telecom SMS fallback gateway is connected; only the parser and endpoint exist.
- In a browser, GPS stops once the phone is locked or the page is closed, so the web app keeps the screen on during an SOS. The Android and iOS apps track in the background.
- Web pages cannot play their own siren from a fully closed app. With the app closed, a locked phone uses the device's notification sound, repeated for urgent alerts. In a browser, iPhones need the site added to the Home Screen (iOS 16.4+) for lock-screen alerts; the iOS app plays the siren instead (see [iOS app](#ios-app)), except when the phone is on silent. The in-app siren needs one tap per visit before browsers allow sound.
- The SOS priority score orders the queue. It never decides who deserves rescue, and operators review every request.

## Future improvements

- An official DHM data agreement and a risk model validated with domain experts
- SMS/USSD SOS and SMS alerts through an NTA-licensed gateway (the `SOS 5 2 1` parser is ready)
- Voice prompts in Nepali for people who cannot read
- Water-level sensors at bridges where there is no DHM gauge
- Error tracking (e.g. Sentry) and a full emergency drill with the municipality
- PostGIS spatial queries and real road-network routing (self-hosted OSRM/Valhalla on OSM data)
- Integration with the NDRRMA BIPAD portal and municipal emergency operations centres
- Volunteer management, shelter supply logistics and team GPS tracking
- AI-assisted hazard-photo classification ("verify before operational use"). Optional, and only after field validation

---

JalSuraksha Nepal · Pilot · Map data © OpenStreetMap contributors
