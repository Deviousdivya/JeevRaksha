# 🐾 JeevRaksha

A full-stack **Animal Rescue & Welfare Platform** connecting citizens with verified NGOs, veterinarians, shelters and authorities - from the first report to recovery and release.

> **Demo status:** this deployment is a working prototype. Case data is stored in the visitor's browser (localStorage) and seeded with sample cases around Bengaluru, so every visitor gets their own sandbox. Authentication is simulated by a role picker. See [Roadmap to production](#roadmap-to-production).

## Features

| Area | What it does |
|---|---|
| **Citizen reporting** | Photo (auto-downscaled), description, incident type, species, GPS or map pin, safety acknowledgement |
| **AI triage** | Rule/signal-based scoring (type, symptoms, species, hazards) → Critical / High / Medium / Low with human-readable reasons and safety advice. Exposed at `POST /api/triage` |
| **Smart assignment** | Ranks verified, available, species-capable NGOs by distance (haversine) with specialist bonus and critical-case weighting. `POST /api/assign` |
| **Escalation** | Each priority has an SLA (5 / 15 / 30 / 60 min). Missed → re-offered to next-nearest NGO → after 2 misses, escalated to authorities. Declines trigger the same path |
| **NGO dashboard** | Incoming offers with SLA countdown, accept/decline, assign rescuer + vehicle, advance rescue stages, availability toggle |
| **Vet interface** | Referred patients, diagnosis / treatment / medicines / recovery status, move to recovery |
| **Admin dashboard** | Org verification, KPIs, response times, NGO performance, hotspot map, escalations, flagged reports, audit log |
| **Case tracking** | Reported → Assigned → Rescue → Vet treatment → Recovery → Shelter/Release → Closed, with guards (e.g. can't start rescue without a rescuer) |
| **Animal digital record** | Animal ID + QR code with rescue & treatment history (reporter contact never exposed) |
| **Notifications** | In-app, per-audience (citizen / NGO / vet / admin) |
| **Trust & safety** | Verified-only matching, role-gated pages, audit log, duplicate (≈150 m / 3 h) and spam/fake heuristics, flags surface to admin without blocking real emergencies |
| **Privacy** | Phone shared only with assigned responder; no PII on public animal record; safety warnings throughout |

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS**
- **Leaflet + OpenStreetMap** (no API key needed)
- **qrcode** for animal QR codes
- Domain logic lives in framework-free, unit-tested TypeScript in [`lib/`](lib)
- Deployed on **Vercel**

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # domain-logic tests (Node's built-in runner, Node 22.6+)
npm run build
```

Try it: open **Sign in** → pick an NGO (e.g. *Street Strays Foundation*) and watch the overdue critical case; fast-forward from the **Admin** dashboard to see escalation; file a report at **/report** and follow it through all stages by switching roles.

## Project layout

```
app/            Next.js routes (report, track, animal, ngo, vet, admin, login, api/*)
components/     UI, map, store (state + escalation clock), role guard
lib/            triage, assign, fraud, engine (state transitions), seed - pure TS
tests/          unit tests for the domain logic
```

## Roadmap to production

The prototype deliberately isolates behaviour in pure functions so the backend swap is mechanical:

1. **Database:** PostgreSQL + PostGIS (Neon/Supabase) via Prisma; geo-queries replace the in-memory haversine ranking.
2. **Auth:** NextAuth/Clerk with phone-OTP for citizens; invite + document verification for organisations; server-enforced RBAC (today's guards are client-side only).
3. **Server-side state transitions:** move `lib/engine.ts` calls behind authenticated API routes / server actions with transactions.
4. **Escalation worker:** Vercel Cron / queue (e.g. QStash) instead of the in-browser timer.
5. **Real notifications:** SMS/WhatsApp (Twilio), web push, email.
6. **Media:** S3/Vercel Blob uploads with EXIF-GPS cross-check and image-model triage; replace rule-based triage with an LLM/vision classifier behind the same `/api/triage` contract.
7. **Realtime:** WebSockets/SSE for live dashboards. Rate limiting and CAPTCHA on public report endpoint.
8. **Compliance:** retention policy for personal data, consent, and data-processing agreements with partner NGOs.

## License

MIT
