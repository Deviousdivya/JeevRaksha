# 🐾 JeevRaksha

A full-stack **Animal Rescue & Welfare Platform** that connects citizens with verified NGOs, veterinarians, shelters and authorities - from the first report to recovery and release.

## Two sites, one backend

| Site | Audience | URL | Auth |
|---|---|---|---|
| **Report site** | Anyone | https://jeevraksha-report.vercel.app | none |
| **Rescue console** | NGOs, vets, government admin | https://jeevraksha-console.vercel.app | access-code sign-in, server-enforced |

Both are **the same Next.js codebase deployed as two Vercel projects** that talk to **one shared Neon Postgres database**. A build-time switch (`NEXT_PUBLIC_APP_MODE=report|console`) plus `proxy.ts` makes each deployment expose only its own pages and API routes (the other half returns 404).

```
 Citizen ──► Report site ──┐                      ┌──► Rescue console ◄── NGO / Vet / Admin
   (public, no login)      │                      │     (signed session cookie)
                           ▼                      ▼
                     Next.js API routes  ──►  Neon Postgres  (cases, orgs, notifications, audit, photos)
                           ▲                      ▲
        live tracking ─────┘   polling (4 s)      └───── console polls for new reports & updates
```

**How a report reaches the console:** the citizen's `POST /api/reports` writes a triaged case to Postgres and auto-matches the nearest verified NGO. The console polls `GET /api/console/state` every 4 s, so the offer appears on that NGO's dashboard within seconds. Every console action (`accept`, `assign`, `advance`, vet notes…) is a transaction on the same row, and the citizen's tracking page - polling `GET /api/reports/:id` - shows the new status, rescuer and timeline almost immediately.

## Features

| Area | What it does |
|---|---|
| **Citizen reporting** | Photo (auto-downscaled JPEG), description, incident type, species, GPS or map pin, safety acknowledgement |
| **AI triage** | Signal-based scoring → Critical / High / Medium / Low with reasons and safety advice (`POST /api/triage`) |
| **Smart assignment** | Ranks verified, available, species-capable NGOs by distance (haversine) with specialist bonus |
| **Escalation** | SLA per priority (5/15/30/60 min). Missed or declined → next-nearest NGO → after 2 misses, the authorities. Runs lazily on every poll (cheap read first), so it works without a scheduler |
| **NGO dashboard** | Incoming offers with SLA countdown, accept/decline, assign rescuer + vehicle, advance stages, availability toggle |
| **Vet interface** | Referred patients, diagnosis / treatment / medicines / recovery |
| **Admin dashboard** | Org verification, issue new access codes, KPIs, response times, NGO performance, hotspots, escalations, flagged reports, audit log |
| **Case tracking** | Reported → Assigned → Rescue → Vet treatment → Recovery → Shelter/Release → Closed, with guards |
| **Animal digital record** | Animal ID + QR code with rescue & treatment history |
| **Notifications** | Per-audience, stored in the DB, shown in the console bell |
| **Trust & safety** | Verified-only matching, duplicate (~150 m / 3 h) and spam heuristics (flag, never block), audit log |

## Maps & location

- **Vector basemap** (MapLibre GL + OpenFreeMap "Liberty" style, OpenStreetMap data) with a one-tap **Satellite** switch (Esri imagery), zoom/fullscreen/scale controls, branded pins (pulsing for critical cases), responder badges, popups, and a real **heatmap** of rescue hotspots.
- **Address search** with autocomplete, **reverse geocoding** (pin → street address, pre-fills the landmark), GPS with an accuracy circle and a draggable pin - all via `/api/geo/*`.
- **Driving routes & ETA** from a responder to the animal: shown to the NGO ("Show route") and to the citizen on the live tracker ("Help is about 9 min away").
- Geocoding uses Photon and routing uses the public OSRM server, both through `lib/geocode.ts`, so swapping to Google Maps / Mapbox / a self-hosted router is a one-file change. The public OSRM/Photon servers are fair-use: for production traffic, self-host them or use a paid provider. The addresses and coordinates a user types or picks are sent to these services to resolve them.

## Security & privacy model

- **Server-enforced RBAC.** Staff APIs require an HMAC-signed, `httpOnly`, `SameSite=Lax`, 12-hour session cookie. Authorisation is decided from the session and the case row (e.g. an NGO may only act on cases offered to *it*; a vet only on its referred patients; admin-only actions are checked server-side). Client-sent names/org ids are never trusted.
- **Role-scoped data.** The console snapshot is filtered per role. Reporter name/phone are revealed only to the NGO *after it accepts*, to the referred vet, and to admin. Other NGOs see map pins only.
- **Public views carry no PII** (no reporter identity, flags or internal data); public map coordinates are rounded.
- Access codes are scrypt-hashed. Login (10/15 min/IP) and report submission (8/h/IP) are rate-limited in the database. State-changing routes reject cross-origin requests. Security headers set in `next.config.mjs`.
- Case ids are random (32^6); anyone holding an id can view that case's public tracking page.

## Tech stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind · MapLibre GL (vector maps) · `pg` → Neon Postgres · `qrcode`. Domain logic lives in framework-free, unit-tested TypeScript in [`lib/`](lib); `lib/engine.ts` state transitions run server-side inside row-locked DB transactions (`lib/repo.ts`).

## Running locally

```bash
npm install
# .env.local
DATABASE_URL=postgres://...        # any Postgres (Neon free tier works)
SESSION_SECRET=<32+ random chars>
STAFF_CODE=<access code shared by all seeded NGOs/vets>
ADMIN_CODE=<administrator access code>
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
| `SESSION_SECRET`, `STAFF_CODE`, `ADMIN_CODE` | ✓ | ✓ |
| `NEXT_PUBLIC_CONSOLE_URL` / `NEXT_PUBLIC_REPORT_URL` (cross-links) | console url | report url |
| `CRON_SECRET` (optional, for `/api/cron/escalate`) | | ✓ |

## Known limits / next steps

- Sign-in is a per-organisation **access code** (admin can issue new ones). For production use email/phone OTP or SSO and an onboarding flow with document verification.
- Live updates use short polling. Move to SSE/WebSockets (or Neon + realtime) at scale.
- Triage is rule-based. Swap `lib/triage.ts` for a vision/LLM classifier behind the same contract.
- Notifications are in-app only; add SMS/WhatsApp/push.
- Photos are stored in Postgres (≤ ~300 KB each); move to object storage (Vercel Blob/S3) at scale.
- Sample data is seeded for the demo. "Reset demo data" in the admin dashboard **wipes all cases**; remove it before real use.

## License

MIT
