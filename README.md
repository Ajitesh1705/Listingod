# ListingFlow

Photograph a garment, get a complete marketplace-ready listing, publish it. No
human in the loop.

The one metric this is built around is **time from signup to first live
listing**. The dashboard shows it because it's the thing worth optimising.

## Shape

```
[ Expo app ]  --HTTPS-->  [ Node backend ]  --->  [ OpenAI Responses API ]
  capture                   extraction engine
  review / edit             marketplace adapters (eBay / Vinted / Depop)
  publish / dashboard       publish queue + SQLite
```

The OpenAI key lives only in `server/.env`. The app holds no secrets and never
talks to OpenAI directly. The backend is deliberately decoupled from the app —
it's the engine, and it could serve a B2B API without the app existing.

```
/shared   listing schema + shared types (single source of truth)
/server   the engine — extraction, adapters, jobs, storage
/app      Expo (React Native) client
```

## Running it

Requires Node 20+.

```bash
npm install
```

**1. Configure the backend**

```bash
cp server/.env.example server/.env
```

Put your OpenAI key in `OPENAI_API_KEY`. Then pick a model — don't guess at the
name, list what your account can actually reach:

```bash
npm run models --workspace server
```

Set the chosen **dated snapshot** (not the floating alias) as `OPENAI_MODEL`.
Pinning means a model rollout can't silently change listing quality.

**2. Create the database**

```bash
npm run db:push --workspace server
```

**3. Run**

```bash
npm run server     # http://localhost:4000
npm run app        # Expo
```

`GET /health` reports whether a model is configured.

### On a real device

The phone can't reach `localhost`. Set both to your machine's LAN IP:

- `server/.env` → `PUBLIC_BASE_URL=http://192.168.x.x:4000`
- `app/.env` → `EXPO_PUBLIC_API_URL=http://192.168.x.x:4000`

## Working on the engine

The fastest loop for judging listing quality — no app, no HTTP, no database:

```bash
npm run extract --workspace server -- ./some-photo.jpg ./its-care-label.jpg
```

Prompt lives in `server/src/engine/prompt.ts`. Most of the listing quality is
there rather than in code, on purpose.

```bash
npm test           # adapter mapping, validation and copy rules
npm run typecheck
```

## What's real and what's simulated

Being straight about this matters more than the demo looking finished.

**Real**

- Photo capture, on-device downscale and compression, upload
- The vision extraction — real photos to a real model, Structured Outputs in
  strict mode, refusals handled as a first-class path
- Editing, and re-validation of every edit server-side
- Per-marketplace category and condition mapping, validation rules, and copy
  reshaping — all three platforms genuinely differ
- The whole self-serve flow: signup → capture → generate → review → publish →
  dashboard

**Simulated** — each one carries a `// PROD:` comment naming its replacement

- Auth. Email in, opaque token out, no verification (`server/src/middleware/auth.ts`)
- Marketplace OAuth (Settings screen)
- Publishing itself. eBay has a real Sell/Inventory API and the adapter is shaped
  like it; **Vinted and Depop have no public listing API at all** — real tools
  drive an authenticated browser session, which is fragile and against their
  terms. Simulated with realistic latency and a small failure rate so the failure
  states are exercised rather than theoretical
- Pricing comps. The model estimates from brand, type and condition and must show
  its reasoning; `// PROD:` seam for real sold-comps data

**Storage** is SQLite and local disk (`// PROD:` Postgres and S3).

## API

All routes except `/auth/signup` need `Authorization: Bearer <token>`.

```
POST   /auth/signup          { email }                 -> { token }
GET    /auth/me                                        -> { email, stats }
POST   /items                multipart photos          -> { itemId }, extraction starts
GET    /items                                          -> item summaries + job status
GET    /items/:id                                      -> item, listing, status
PATCH  /items/:id/listing    { listing }               -> saves edits
POST   /items/:id/validate   { marketplaces[] }        -> per-marketplace results + mapped copy
POST   /items/:id/publish    { marketplaces[] }        -> creates publish jobs
GET    /items/:id/jobs                                 -> per-marketplace job status
DELETE /items/:id
```

Item status: `uploaded → extracting → ready | extraction_failed`
Publish job status: `queued → publishing → live | failed`
