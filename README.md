# 🐾 JeevRaksha

A full-stack **Animal Rescue & Welfare Platform** that connects citizens with verified NGOs, veterinarians, shelters and authorities - from the first report to recovery and release.

## Two sites, one backend

| Site | Audience | URL | Access |
|---|---|---|---|
| **Report site** | Anyone | https://jeevraksha-report.vercel.app | none - no account needed |
| **Rescue console** | NGOs, vets, government admin | https://jeevraksha-console.vercel.app | email + password (self-registration, admin approval) |

Both are **the same Next.js codebase deployed as two Vercel projects** that talk to **one shared Neon Postgres database**. A build-time switch (`NEXT_PUBLIC_APP_MODE=report|console`) plus `proxy.ts` makes each deployment expose only its own pages and API routes (the other half returns 404).

```
 Citizen --> Report site --+                       +--> Rescue console <-- NGO / Vet / Admin
   (public, no login)      |                       |     (signed session cookie)
                           v                       v
                     Next.js API routes  -->  Neon Postgres  (cases, orgs, users, notifications, audit, photos)
                           ^                       ^
        live tracking -----+   polling (4 s)       +----- console polls for new reports & updates
```

**How a report reaches the console:** the citizen's `POST /api/reports` writes a triaged case to Postgres and auto-matches the nearest *approved* NGO. The console polls `GET /api/console/state` every 4 s, so the offer appears on that NGO's dashboard within seconds. Every console action (accept, assign, advance, vet notes...) is a transaction on the same row, and the citizen's tracking page (polling `GET /api/reports/:id`) shows the new status, rescuer, route and ETA almost immediately.

## How organisations get access

1. **Register** at the console (`/register`): organisation type, registration / licence number, contact person, base location (map pin), species handled, rescuers and vehicles, and a password. The account is created in a **pending** state.
2. A **platform administrator** reviews the application in *Admin -> Organisation applications* and **approves** or **rejects** it (a reason is shown to the applicant).
3. Once approved, the organisation appears on the map and starts receiving nearby cases. While pending it can sign in to see its status but receives no cases.
4. Administrators can add other administrators, issue temporary passwords, and disable accounts (*Admin -> Users & access*). Everyone can change their own password at `/account`.

**First-time setup:** the first administrator is created from the `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables on first start. Sign in, add yourself as an administrator with your real email, then disable the bootstrap account.

**Sample network:** a fresh database is seeded with demo organisations and cases around Bengaluru (clearly badged "sample") so the product can be explored immediately. Their logins are listed on the console sign-in page and only unlock sample organisations. **Admin -> Remove sample data** deletes them in one click when real organisations join; real cases that were routed to a sample responder are re-offered to remaining NGOs or the authorities.

## Features

| Area | What it does |
|---|---|
| **Citizen reporting** | Photo (auto-downscaled JPEG), description, incident type, species, GPS / address search / map pin, safety acknowledgement. No account needed |
| **AI triage** | Signal-based scoring -> Critical / High / Medium / Low with reasons and safety advice (`POST /api/triage`) |
| **Smart assignment** | Ranks approved, available, species-capable NGOs within 60 km by distance, specialism and current workload |
| **Escalation** | SLA per priority (5/15/30/60 min). Missed or declined -> next-nearest NGO -> after 2 misses, the authorities. Runs lazily on every poll (cheap read first), so it works without a scheduler |
| **NGO dashboard** | Incoming offers with SLA countdown, accept/decline, assign rescuer + vehicle, route + ETA, advance stages, manage team/vehicles/species, availability toggle |
| **Vet interface** | Referred patients, diagnosis / treatment / medicines / recovery |
| **Admin dashboard** | Application review, user management, KPIs, response times, NGO performance, hotspots, escalations, flagged reports, audit log |
| **Case tracking** | Reported -> Assigned -> Rescue -> Vet treatment -> Recovery -> Shelter/Release -> Closed, with guards |
| **Animal digital record** | Animal ID + QR code with rescue & treatment history |
| **Notifications** | Per-audience, stored in the DB, shown in the console bell |
| **Trust & safety** | Approved-only matching, duplicate (~150 m / 3 h) and spam heuristics (flag, never block), audit log |

## What makes it different

| Capability | What it does |
|---|---|
| **Works offline** | Installable PWA. The report form opens with no signal; a report written offline is stored on the phone and **sent automatically** when the connection returns. A saved-reports banner shows progress. |
| **Hindi + English** | One tap switches the citizen experience to Hindi (browser language auto-detected). The AI reads reports written in any language and summarises them in English for responders. |
| **AI vision triage (Claude)** | When `ANTHROPIC_API_KEY` is set, every report (text + photo) gets a second opinion from Claude after dispatch: injuries, urgency, species mismatch, "does this look like a real incident". It can only **raise** urgency, never delay help, and is skipped silently if unavailable. |
| **Community volunteers (the backup when no NGO responds)** | Anyone can sign up as a volunteer in a minute (safety pledge, range, animals they are comfortable with). When no NGO takes a case, nearby volunteers are alerted **in parallel with the authorities**; the first to claim wins, shares live GPS, updates the reporter through the masked chat and reports what they did. Unverified volunteers are only offered animals a layperson can safely attend (no snakes, wildlife, large or aggressive animals); admins can verify volunteers for wider scope. A claim that goes silent is released after 15 minutes and re-broadcast. |
| **Live rescue tracking** | When the NGO starts a rescue, its console shares the phone's **real GPS** (with permission). The reporter watches the rescuer move on the map with a route, a live ETA and a breadcrumb trail; **arrival is detected automatically** (GPS within 80 m, poor fixes can't fake it), the rescuer confirms "reached the animal", the vet confirms "received at the clinic", and the diagnosis, treatment and medicines appear on the tracker as the vet records them. Strangers with only the case ID see a position blurred to ~100 m; the exact position and trail need the reporter's private link; tracking ends the moment the animal is handed to a vet. |
| **Explainable, load-aware dispatch** | Nearest *approved* NGO within 60 km, nudged by species expertise and **current workload**, so one NGO is not buried while another is idle. The timeline states why: "5.2 km away, handles dogs, 2 active cases". Beyond 60 km a case goes straight to the authorities. |
| **Masked messaging** | Reporter and rescuers chat inside the platform: no phone numbers exchanged. The reporter's private key lives only in their link/device. |
| **Mass-incident detection** | 3+ open reports within 2 km in 3 hours raise an alert (flood, fire, poisoning, accident) so authorities coordinate one incident, not N tickets. |
| **Predictive demand & coverage gaps** | Forecasts where rescues are likely in the next 6 hours (recency × time of day × severity) and flags hot areas with no nearby NGO. |
| **Privacy by design** | Reporter name/phone/email/messages auto-erased 30 days after closure; reporters can erase their own data any time; public views carry no PII. |
| **Admin go-live checklist & exports** | A real readiness panel computed from the deployment, plus CSV exports (no reporter PII), all audit-logged. |

## The escalation ladder (nobody is left waiting)

1. **Nearest approved NGO** within 60 km, matched by distance, species expertise and current workload (SLA 5 / 15 / 30 / 60 min by priority).
2. **Next NGO** if the first declines or times out.
3. **Authorities alerted *and* community volunteers alerted in parallel** (10 km first). A case that predates any volunteer, or one where a volunteer joins later, is offered to them automatically.
4. **The reporter can push further:** "Alert more volunteers" widens the circle to 25 km, then 40 km (rate-limited), share the case on WhatsApp to recruit people, or mark it resolved if the animal is safe. Administrators see every unattended case, oldest first, and can broadcast wider or close duplicates and false reports.
5. **Volunteer safety rails:** safety pledge at sign-up, a hazard gate by species and wording, at most 2 open claims each, no reporter identity (masked chat only), and a "release" button that re-opens the case for others.

The production database starts **empty**: no sample organisations or cases are seeded unless `SEED_DEMO=true` is set for a local demo.

## How live tracking works (and its limits)

1. The NGO accepts and assigns a rescuer, then presses **Start rescue**. The console asks for location permission and begins sharing (a post every 5 s, only when the phone moved 10 m or every 20 s as a heartbeat).
2. The server keeps the latest fix and a thinned trail for that trip, validates every fix, and rejects posts from anyone but the responding NGO.
3. The reporter's tracker polls every 3 s: map marker, route from the rescuer's *real* position, ETA, journey checklist (trip started, arrived, reached the animal, received at the clinic) and the treatment card.
4. Handing the animal to a vet, or pausing, clears the live position immediately.

**Limits to know:** browsers pause GPS in background tabs, so the rescuer should keep the console page open during the trip (a native Android/iOS app is the way to track in the background); accuracy is whatever the phone's GPS gives; routes and ETAs come from the public OSRM server (assumes normal car traffic); updates are short-polling (3-5 s), not push.

## Maps & location

- **Vector basemap** (MapLibre GL + OpenFreeMap "Liberty" style, OpenStreetMap data) with a one-tap **Satellite** switch (Esri imagery), zoom/fullscreen/scale controls, branded pins (pulsing for critical cases), responder badges, popups, and a real **heatmap** of rescue hotspots.
- **Address search** with autocomplete, **reverse geocoding** (pin → street address, pre-fills the landmark), GPS with an accuracy circle and a draggable pin - all via `/api/geo/*`.
- **Driving routes & ETA** from a responder to the animal: shown to the NGO ("Show route") and to the citizen on the live tracker ("Help is about 9 min away").
- Geocoding uses Photon and routing uses the public OSRM server, both through `lib/geocode.ts`, so swapping to Google Maps / Mapbox / a self-hosted router is a one-file change. The public OSRM/Photon servers are fair-use: for production traffic, self-host them or use a paid provider. The addresses and coordinates a user types or picks are sent to these services to resolve them.

## Production notes

**Built in:** server-enforced RBAC with session revocation (disabling a user or changing a password invalidates cookies within seconds), strict CSP and security headers, rate limiting, upload validation, CSRF origin checks, audit log, health endpoint (`/api/health`), error/404 pages, privacy and terms pages, robots/sitemap (console is `noindex`), cookieless analytics, GitHub Actions CI (type-check, tests, both builds, audit), and database migrations that upgrade in place.

**Optional integrations (set as Vercel environment variables, all degrade gracefully):**

| Variable | Enables |
|---|---|
| `RESEND_API_KEY` + `MAIL_FROM` | Password reset emails, approval/rejection notices, reporter status emails |
| `ANTHROPIC_API_KEY` | AI vision triage (Claude) |
| `RETENTION_DAYS` | Days after closure before reporter PII is erased (default 30, min 7) |

**Before real launch, still on you:** remove the sample data and bootstrap admin (the *Go-live readiness* panel tells you), attach your own domains, have a lawyer review the privacy/terms templates, and decide your emergency-escalation policy. For scale, move geocoding/routing off the public OSM servers, photos to object storage, and live updates to push (SSE/WebSockets).

## Security & privacy model

- **Server-enforced RBAC.** Staff APIs require an HMAC-signed, `httpOnly`, `SameSite=Lax`, 12-hour session cookie. Authorisation is decided from the session and the case/org row (an NGO may only act on cases offered to *it*; a vet only on its referred patients; approvals and user management are admin-only). Client-sent names/org ids are never trusted. Organisations awaiting approval cannot act on cases.
- **Role-scoped data.** The console snapshot is filtered per role. Reporter name/phone are revealed only to the NGO *after it accepts*, to the referred vet, and to admin. Other NGOs see map pins only.
- **Public views carry no PII** (no reporter identity, flags or internal data); public map coordinates are rounded.
- Passwords are scrypt-hashed (min. 10 chars, letters + numbers). Login (15/15 min/IP and 8/15 min/account) and report submission (8/h/IP) are rate-limited in the database. State-changing routes reject cross-origin requests. Security headers set in `next.config.mjs`.
- Case ids are random (32^6); anyone holding an id can view that case's public tracking page.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind · MapLibre GL (vector maps) · `pg` → Neon Postgres · `qrcode`. Domain logic lives in framework-free, unit-tested TypeScript in [`lib/`](lib); `lib/engine.ts` state transitions run server-side inside row-locked DB transactions (`lib/repo.ts`).

## Running locally

```bash
npm install
# .env.local
DATABASE_URL=postgres://...        # any Postgres (Neon free tier works)
SESSION_SECRET=<32+ random chars>
ADMIN_EMAIL=<first administrator email>
ADMIN_PASSWORD=<first administrator password>
npm run dev                        # APP_MODE defaults to "all": both sites on one origin
npm test                           # domain + security tests (Node 22.6+)
```

Tables are created and seeded with sample organisations and cases on first request. Set `NEXT_PUBLIC_APP_MODE=report` or `console` to run one half only.

## Deploying (what this repo uses)

Two Vercel projects from this repo, same `DATABASE_URL`:

| Env var | report | console |
|---|:-:|:-:|
| `NEXT_PUBLIC_APP_MODE` | `report` | `console` |
| `DATABASE_URL` | ✓ | ✓ |
| `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | ✓ | ✓ |
| `NEXT_PUBLIC_CONSOLE_URL` / `NEXT_PUBLIC_REPORT_URL` (cross-links) | console url | report url |
| `CRON_SECRET` (optional, for `/api/cron/escalate`) | | ✓ |

## Known limits / next steps

- Sign-in is email + password with admin approval. For production add email verification, MFA/SSO, password reset by email, and document upload for verification. No email/SMS provider is wired in yet, so approvals and notifications are in-app only.
- Live updates use short polling. Move to SSE/WebSockets (or Neon + realtime) at scale.
- Triage is rule-based. Swap `lib/triage.ts` for a vision/LLM classifier behind the same contract.
- Notifications are in-app only; add SMS/WhatsApp/push.
- Photos are stored in Postgres (≤ ~300 KB each); move to object storage (Vercel Blob/S3) at scale.
- Sample data is seeded for the demo. "Reset demo data" in the admin dashboard **wipes all cases**; remove it before real use.

## License

MIT
