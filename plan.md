# Build Spec — ListingFlow Demo (React Native + OpenAI)

You are building a working demo of an AI listing app for a fashion-resale company (Aistetic / ListingFlow). The product's one job: **a reseller photographs a clothing item and gets a complete, marketplace-ready listing, then publishes it — with no human in the loop.**

This is a portfolio/pitch demo for a Founding Product Engineer application, so two things must be true above all else:
1. The core magic is **real**, not mocked — a real photo goes to a real vision model and comes back as real structured listing data.
2. The **self-serve flow is complete** — signup → capture → generate → review → publish → dashboard, with nothing requiring a human to intervene.

Optimise the whole experience for one metric: **time-to-first-published-listing.** Everything else is secondary.

Build incrementally in the milestone order at the bottom. Do not attempt the whole thing in one pass. After each milestone, stop and confirm it runs.

---

## 1. Architecture overview

Two deployable pieces:

**A. Mobile app** — Expo (React Native, TypeScript). Runs on the user's phone. Handles capture, review/edit, publish, dashboard. Contains **no secrets** and never calls OpenAI directly.

**B. Backend engine** — Node + TypeScript service. Holds the OpenAI key, runs the extraction pipeline, holds the marketplace adapters, stores items/listings, and runs publish jobs. The app talks to it over HTTPS. This backend is deliberately the "engine" that could also power a B2B API later — keep it clean and decoupled from the app.

```
[ Expo app ]  --HTTPS-->  [ Node backend ]  --->  [ OpenAI Responses API ]
  capture                   extraction engine
  review/edit               marketplace adapters (eBay / Vinted / Depop)
  publish/dashboard         job queue + storage (SQLite)
```

The OpenAI API key lives ONLY in the backend `.env`. Never ship it in the app.

---

## 2. Tech stack (use these exact choices)

**App**
- Expo (managed workflow) + TypeScript
- Expo Router (file-based routing)
- `expo-camera`, `expo-image-picker` (capture)
- `expo-image-manipulator` (on-device downscale + compress before upload)
- `expo-google-fonts` (for the type below)
- TanStack Query (server state / polling job status)
- Zustand (local UI state)
- Styling: plain `StyleSheet` with a central `theme/tokens.ts`. Do not pull in a UI kit.

**Backend**
- Node + TypeScript + Express
- `openai` official SDK
- `zod` for the listing schema + `zod`-to-JSON-schema for OpenAI strict structured outputs
- Prisma + SQLite (demo persistence; note in code that this swaps to Postgres for prod)
- `multer` for multipart image upload
- Simple in-process job runner (a queue table polled on an interval) — no external queue needed for the demo

**Distribution**
- EAS (Expo Application Services) for device builds
- Backend deploys to Render (or Railway) as a standard web service

---

## 3. The listing engine (backend) — this is the core, build it first and carefully

### 3.1 Extraction call
- Use OpenAI's current vision-capable flagship via the **Responses API**. As of writing that's `gpt-5.6` — confirm the current model name at build time and pin the dated snapshot rather than the floating alias.
- One call per item, with all of that item's photos attached as image inputs.
- Use **Structured Outputs in strict mode** with a `json_schema` derived from the Zod schema below. This guarantees the output conforms — no missing keys, no invalid enums.
- **Handle refusals as a first-class error path**: the model may return a refusal object instead of the JSON. Detect it and mark the item `extraction_failed` with a readable reason, rather than throwing a parse error.
- System prompt = a resale-cataloguing expert that knows marketplace taxonomies. Hard rules in the prompt:
  - Extract only what is visible in the photos. Do NOT guess.
  - If unsure about a field, return your best value AND set its confidence low + `needs_review: true`.
  - Read the care/brand label photo carefully — brand, size, and fabric composition should come from it when present.

### 3.2 Listing schema (Zod — this defines "what a listing includes")
Core object is marketplace-agnostic:

```ts
const Condition = z.enum(["new_with_tags", "excellent", "good", "fair"]);

const FieldConfidence = z.object({
  value: z.string(),
  confidence: z.number().min(0).max(1),
  needs_review: z.boolean(),
});

const Listing = z.object({
  title: z.string(),                 // keyword-front-loaded, <=80 chars
  description: z.string(),           // what it is, condition notes, measurements, styling
  category: z.string(),              // internal taxonomy
  subcategory: z.string(),
  brand: FieldConfidence,
  garment_type: z.string(),
  size: z.object({
    as_labelled: z.string(),
    normalized: z.string(),          // e.g. "UK 12"
    confidence: z.number(),
    needs_review: z.boolean(),
  }),
  color_primary: z.string(),
  color_secondary: z.string().nullable(),
  material: FieldConfidence,         // fabric composition from label
  condition: Condition,
  condition_notes: z.string(),
  measurements: z.object({           // cm; null if not derivable
    pit_to_pit: z.number().nullable(),
    length: z.number().nullable(),
    waist: z.number().nullable(),
    inseam: z.number().nullable(),
  }),
  defects: z.array(z.string()),      // honest flaw disclosure
  style_tags: z.array(z.string()),
  keywords: z.array(z.string()),
  pricing: z.object({
    suggested: z.number(),
    low: z.number(),
    high: z.number(),
    currency: z.string(),            // "GBP"
    reasoning: z.string(),
  }),
});
```

### 3.3 Pricing
Demo version: the model estimates price from brand + category + condition and must fill `pricing.reasoning`. In code, leave a clearly-commented `// PROD: replace with real comps (eBay Browse / Marketplace Insights API)` seam so the upgrade path is obvious.

### 3.4 Marketplace adapters
Define a common interface and one module per marketplace under `adapters/`:

```ts
interface MarketplaceAdapter {
  key: "ebay" | "vinted" | "depop";
  mapCategory(listing): string;          // -> platform category/catalog ID
  mapCondition(listing): string;         // -> platform condition value
  formatCopy(listing): { title: string; description: string }; // per-platform limits + register
  validate(listing): ValidationResult;   // { ok, missing: string[], warnings: string[] }
  publish(listing): Promise<PublishResult>; // SIMULATED in demo
}
```

Platform-specific rules to actually implement in `validate` and `formatCopy`:
- **eBay** — has a real Sell/Inventory API. Requires item specifics (aspects) per category + condition ID + business policies. Format copy keyword-dense and formal. Shape `publish` like the real API but simulate the network call.
- **Vinted** — NO official public API; real publishing is session/browser-driven automation. Add a code comment saying so. `validate` must require brand + category + size + condition + parcel size + price + photos, and reject/flag if brand isn't in a (stubbed) known-brands list. Format copy short.
- **Depop** — NO official public API either (same automation reality; note it). Format copy casual/hashtag-driven.

`validate` runs BEFORE publish and its result drives the review-screen UI, so failures explain themselves.

### 3.5 API endpoints
```
POST   /auth/signup              { email } -> { token }           (stubbed, no real auth)
POST   /items                    multipart photos -> { itemId }; kicks off extraction async
GET    /items                    -> [ item summaries + status ]
GET    /items/:id                -> { item, listing, extractionStatus }
PATCH  /items/:id/listing        { listing } -> saves user edits
POST   /items/:id/validate       { marketplaces[] } -> per-marketplace ValidationResult
POST   /items/:id/publish        { marketplaces[] } -> creates publish jobs
GET    /items/:id/jobs           -> per-marketplace job statuses
```
Item status lifecycle: `uploaded -> extracting -> ready -> extraction_failed`.
Publish job status lifecycle: `queued -> publishing -> live -> failed(reason)`.

Store uploaded images to local disk for the demo (comment: `// PROD: S3`).

---

## 4. The app (self-serve flow, screen by screen)

Every screen must handle empty + error + loading states in the interface's own voice (no apologies, always say what to do next). This is the "owning the self-serve experience" part — treat it as first-class, not polish.

1. **`/onboarding`** — email field, "Start free — no card." One tap to continue. Sets the token.
2. **`/(tabs)/capture`** — camera + library picker; allow multiple photos per item. Show a persistent nudge: **"Add a photo of the care/brand label for better results."** On confirm: run `expo-image-manipulator` to resize longest edge to ~1280px + JPEG 0.8, then `POST /items`.
3. **`/generating`** — while backend extracts. Poll `GET /items/:id`. Keep copy calm and boring (no drama). Advance automatically to review when `ready`.
4. **`/listing/[id]/review`** — editable fields for the whole listing. Any field with `needs_review: true` is visually flagged with a short prompt to confirm it. Marketplace toggles (eBay / Vinted / Depop); toggling runs `POST /validate` and shows per-platform missing fields inline. Save edits via `PATCH`.
5. **`/listing/[id]/publish`** — "Publish" button (disabled until selected marketplaces pass validation). On tap: `POST /publish`, then poll `GET /jobs` and show per-platform status moving queued → publishing → live. The button label and the resulting status use the same verb ("Publish" → "Published/Live").
6. **`/(tabs)/dashboard`** — all items with thumbnail, title, status chips per marketplace. Surface the activation metric at the top: **time from signup to first live listing**, and count of live listings.
7. **`/(tabs)/settings`** — "Connected marketplaces" with stubbed connect buttons (comment: `// PROD: OAuth`).

---

## 5. Design direction

Spend boldness in exactly one place; keep everything else quiet and precise.

**Signature motif: the garment care-label / swing tag.** Listing cards are styled as clip-on garment tags — hairline border, a small punched "hole" at the top, and **monospace field labels in the style of a printed care label** (BRAND / SIZE / COMPOSITION). This is specific to resale and avoids the generic AI-SaaS look. Do not use a cream background with a serif display and a terracotta accent — that's the default tell; go the utilitarian printed-label route instead.

**Tokens (`theme/tokens.ts`):**
```
paper:    #F7F7F5   (cool near-white, NOT warm cream)
ink:      #1A1A1A
line:     #D8D6D0   (hairlines / tag borders)
accent:   #2438E0   (single confident action color)
live:     #1F8A4C   (success / "live" state only)
flag:     #C2410C   (needs-review only)
```

**Type (via expo-google-fonts):**
- Display / headings: **Archivo** (or Archivo Narrow) — condensed, utilitarian
- Body: **Inter**
- Utility / care-label field labels: **Space Mono**

Motion: minimal. One calm transition into the review screen when a listing lands. Respect reduced-motion. Ensure visible focus states and it works down to small phones.

---

## 6. What is real vs stubbed (be honest in code comments)

- **Real:** photo capture, on-device compression, upload, the OpenAI vision extraction → structured listing, editing, per-marketplace validation + category/condition mapping + copy reshaping, the full self-serve navigation.
- **Stubbed (shaped to look like a thin swap):** auth (email → fake token), marketplace OAuth, actual publishing (simulated with realistic per-platform latency + occasional failure), comps-based pricing.

Each stub gets a `// PROD:` comment naming exactly what replaces it.

---

## 7. Repo layout

```
/app        Expo project
/server     Node backend (the engine)
/shared     shared TypeScript types (listing schema types)
README.md   run + EAS build instructions
```

Secrets: `server/.env` with `OPENAI_API_KEY=...`. Add `.env.example`. App reads backend URL from `app.config` / an env var, defaulting to localhost for dev.

---

## 8. Build order (milestones — stop and verify after each)

- **M0 — Scaffold.** Both projects boot. Shared types wired. `README` with run steps.
- **M1 — Engine.** Backend extraction pipeline works end to end. Verify by `curl`ing `POST /items` with a real clothing photo and getting back a valid, schema-conformant listing. This is the highest-risk piece — get it solid before touching the app.
- **M2 — Core magic in the app.** Capture → compress → upload → generating → review. A real photo produces a real editable listing on a phone/simulator.
- **M3 — Marketplace layer.** Adapters, validation, mapping, copy reshaping. Toggles show inline per-platform validation on the review screen.
- **M4 — Publish + dashboard.** Publish jobs, per-platform status polling, dashboard with status chips + activation metric.
- **M5 — Design + states.** Apply the care-label design system. Fill in every empty/error/loading state.
- **M6 — Device build.** `eas build` for internal distribution: Android APK/install link + iOS TestFlight, so it can be handed to someone to try on a real phone. (Requires an Apple Developer account for TestFlight.)

## 9. Acceptance criteria (definition of done)

- A real garment photo (with a label shot) yields a coherent, accurate, schema-valid listing including a priced suggestion with reasoning.
- Low-confidence fields are flagged for review in the UI.
- Selecting Vinted with a missing required field blocks publish and says exactly what's missing.
- A user can go signup → published (simulated) listing without any manual/back-end intervention.
- The app runs on a real device via an EAS build link.
- No secret is present anywhere in `/app`.