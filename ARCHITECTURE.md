# Architecture

How ListingFlow works, and why it's shaped this way.

The product does one thing: a reseller photographs a garment and gets a
complete, marketplace-ready listing, then publishes it — with nobody in the
loop. Everything below serves the metric that follows from that: **time from
signup to first live listing.**

---

## 1. The shape

Two deployables and a shared contract.

```
┌─────────────────────┐         ┌──────────────────────────────┐        ┌──────────────┐
│   Expo app          │  HTTPS  │   Node backend (the engine)  │        │  OpenAI      │
│   iOS / Android     │────────▶│                              │───────▶│  Responses   │
│                     │  bearer │   extraction pipeline        │        │  API         │
│   capture           │  token  │   marketplace adapters       │        └──────────────┘
│   review / edit     │◀────────│   publish queue              │
│   publish           │  JSON   │   SQLite + local disk        │───────▶┌──────────────┐
│   dashboard         │         │                              │        │  eBay Sell   │
└─────────────────────┘         └──────────────────────────────┘        │  Inventory   │
         │                                    │                         └──────────────┘
         └──────────────┬─────────────────────┘
                        │
              ┌───────────────────┐
              │  @listingflow/    │   Listing schema, statuses,
              │  shared           │   view models, validation rules
              └───────────────────┘
```

**Why two pieces rather than one.** The app holds no secrets and never talks to
OpenAI. The key lives in `server/.env` and nowhere else — an app bundle is
readable by anyone who installs it, so a key shipped inside one is a key you have
published. The split also means the engine is a product on its own: the same
backend could serve a B2B API with no app in front of it, which is why nothing in
`/server` imports from `/app` or knows a phone exists.

```
/shared    the contract — Zod listing schema, statuses, validation rules
/server    the engine — extraction, adapters, jobs, storage
/app       the client — Expo (React Native), file-based routing
```

`shared` is consumed as TypeScript source by both sides. Metro bundles it
directly and the server runs it through `tsx`, so there's no build step to keep
in sync and no chance of the app and server disagreeing about what a listing is.

---

## 2. The listing engine

### The one call

One OpenAI Responses API call per item, with every photo of that item attached as
an `input_image` at `detail: "high"`. High detail costs more tokens, but care
labels are small print — at low detail the composition and size are unreadable,
which defeats the feature.

**Structured Outputs in strict mode.** The Zod `Listing` schema is passed through
`zodTextFormat`, so the model's response is guaranteed to match the schema. This
removes an entire class of failure: there is no JSON parsing, no missing keys, no
invalid enum values. What remains are four failure modes, each handled explicitly
in `server/src/engine/extract.ts`:

| Failure | Handling |
|---|---|
| **Refusal** — model returns a refusal object instead of JSON | Detected in `response.output`, surfaced as a readable reason. Never a parse error. |
| **Incomplete** — ran out of output tokens mid-object | Detected via `response.status`, told to retry with fewer photos. |
| **Invalid output** — schema-valid but semantically wrong | Caught by `assertListingInvariants`. |
| **API error** — 401 / 404 / 429 / timeout | Mapped to a message naming the actual fix. |

The schema lives inside the strict-mode JSON Schema subset: every property is
required, optionality is expressed with `.nullable()` rather than `.optional()`,
and there are no numeric `minimum`/`maximum` constraints (strict mode rejects
them). The range checks that can't be expressed in the schema run after parsing.

### Trusting the model exactly as far as it deserves

Most of the listing quality lives in `server/src/engine/prompt.ts` rather than in
code, deliberately. The core rule given to the model is *extract, don't invent* —
a resale buyer returns an item when the listing overstates it, so an honest gap
costs nothing and an invented detail costs a return.

Three fields carry a confidence and a `needs_review` flag: brand, size, material.
These are the three read off the care label, and they're the three the model is
most likely to guess at. `needs_review` drives the review screen's flagged
treatment.

**Measurements are treated as untrusted.** A vision model cannot measure — there
is no tape in the photo — but asked for a number it will supply one. Observed in
practice: `0` used as a stand-in for "unknown", and a confident `124cm`
pit-to-pit (a 248cm chest) with a `15cm` inseam on a jacket. The first is
obviously wrong; the second is the dangerous one, because it looks like data.

So there are two layers. The prompt says null is the expected answer. Then
`normalizeListing` drops anything outside physically plausible bounds
(`MEASUREMENT_BOUNDS` in `shared/src/listing.ts`). A missing measurement costs a
buyer's question; a wrong one costs a return.

### Pricing

The model estimates from brand, garment type and condition, and must fill
`pricing.reasoning` with the specific drivers it used — the seller reads that to
decide whether to trust the number. It is explicitly told not to claim it looked
at live comparable sales, because it didn't.

`// PROD:` seam for real sold-comps data (eBay Browse / Marketplace Insights).

---

## 3. Marketplace adapters

One module per marketplace behind a common interface
(`server/src/adapters/types.ts`), so the engine stays marketplace-agnostic and a
fourth marketplace is a new file rather than an edit to existing ones.

```ts
interface MarketplaceAdapter {
  key: MarketplaceKey;
  mapCategory(listing): { id, path };      // internal taxonomy -> platform category
  mapCondition(listing): { id, label };    // our 4 values -> platform vocabulary
  formatCopy(listing): { title, description };  // platform limits + register
  validate(listing, ctx): ValidationResult;     // runs BEFORE publish
  publish(listing, ctx): Promise<PublishResult>;
}
```

The three platforms genuinely differ, and the adapters encode the differences
rather than pretending they're the same:

| | Title limit | Register | Blocking rules |
|---|---|---|---|
| **eBay** | 80 | Formal, keyword-dense, spec sheet | Item specifics (brand, size, colour, type), price, photos |
| **Vinted** | 60 | Plain and factual, grid-scannable | Brand, size, category, price, photos |
| **Depop** | 65 | Casual, lower case, ≤5 hashtags | Size, category, price, photos |

`validate` runs before publish and its result drives the review screen, so a
failure explains itself in place — the seller finds out Vinted needs a brand
while they're still editing, not after tapping Publish. Every blocking message
names the field and what to do about it.

Validation runs **twice**: once in the app to disable the button, and again
server-side in `POST /items/:id/publish`. The button is not the authority on what
is allowed to go live.

### What's real and what's simulated

Being straight about this matters more than the demo looking finished.

**eBay is real** when credentials are configured. It has a public Sell/Inventory
API, and `publishToEbay` runs the actual three-call sequence:

```
PUT  /sell/inventory/v1/inventory_item/{sku}     the product + item specifics
POST /sell/inventory/v1/offer                    price, category, 3 policy IDs
POST /sell/inventory/v1/offer/{offerId}/publish  makes it live
```

Auth is OAuth 2 authorization-code — listing acts on behalf of a seller, so it
needs a *user* token, not client credentials. Access tokens are cached in memory
and refreshed a minute before expiry.

**Vinted and Depop cannot be real.** Neither publishes a listing API. Real
third-party tools drive an authenticated browser session, which is fragile and
against both platforms' terms, so this project doesn't. The honest production
paths are a partnership, or generate-and-hand-off with a deep link into the
platform's own upload form pre-filled. Everything up to that point — mapping,
validation, copy — is real and is what makes either path viable.

Simulated publishes carry `simulated: true` all the way through to a `(sim)`
marker on the status chip. A simulated "Live" must never read as a real one.

---

## 4. Data flow: photo to published listing

```
 App                          Server                        External
 ───                          ──────                        ────────
 capture photos
 downscale to 1280px,
 JPEG 0.8  ─── multipart ──▶  POST /items
                              write files to disk
                              item.status = "extracting"
                              201 { itemId }  ◀─── returns immediately
                                   │
                                   └─▶ runExtraction()  ──▶  OpenAI Responses API
 poll GET /items/:id                   (detached)              (~16-30s)
   every 1.5s                          │
                                       ▼
                              status = "ready" | "extraction_failed"
 auto-advance to review ◀──────────────┘

 edit fields
 validateListing() locally
             ─── PATCH ────▶  /items/:id/listing
                              Zod parse -> normalize -> validateListing()

 toggle marketplaces
             ─── POST ─────▶  /items/:id/validate
                              per-adapter validate() + mapped copy

 tap Publish ─── POST ────▶    /items/:id/publish
                              re-validate server-side
                              upsert PublishJob rows (queued)
                              202
                                   │
                              job runner polls every 750ms
                                   │
                                   ├─▶ adapter.publish()  ──▶  eBay Sell API
 poll GET /items/:id/jobs           │                          (or simulator)
   every 1s                         ▼
                              status = "live" | "failed"
```

**Extraction is detached from the upload request.** The POST returns as soon as
the files are on disk, because a 30-second HTTP request is a request that times
out on a train. The app polls; the pipeline owns the item's terminal state.

**The pipeline is the only writer of item status,** so an item can't be left
mid-flight by a partial code path. Two safety nets back that up: a hard timeout
on the OpenAI call (without it, a stalled request leaves an item `extracting`
forever while the app polls a status that will never change), and
`recoverStrandedItems()` at boot, which fails anything left `extracting` by a
restart — since extraction runs in-process, nothing else will ever resume it.

### The publish queue

A queue table polled on an interval, in-process. Deliberately the simplest thing
that gives real async publish semantics without standing up Redis for a demo.

`queued → publishing → live | failed`, with `attempts` on the row and a
`@@unique([itemId, marketplace])` constraint so re-publishing resets the existing
row rather than stacking duplicates.

`// PROD:` a real queue (BullMQ/SQS) with backoff and a dead-letter queue. The
state machine survives that swap; only the polling loop is thrown away.

---

## 5. Validation: one rule set, two enforcers

`shared/src/validation.ts` holds every field-level rule. The review screen
imports it to disable Save and attach a message under the offending field; the
PATCH endpoint imports the *same function* to reject the request.

This is the point of `shared` existing. If the rules were restated on each side,
they would drift, and the failure mode is the bad one: an app that permits
something the server refuses, or a server that accepts something the app blocked.

Three layers, each catching what the one before it can't express:

| Layer | Catches |
|---|---|
| `Listing` (Zod) | Shape — missing keys, wrong types, invalid enums |
| `validateListing` | Meaning — blank brand, £0 price, price outside its own range, 81-char title, implausible measurements |
| `adapter.validate` | Platform rules — eBay item specifics, Vinted brand catalogue |

`parsePrice` exists because `Number(text) || 0` turned "twenty" into `0`, which
then failed with a baffling "set a price above £0" instead of "that isn't a
number". The review screen keeps the raw text so it can say the true thing.

---

## 6. The app

Expo Router, file-based:

```
/onboarding              email -> token, one tap
/(tabs)/capture          camera + library, compress, upload
/generating/[id]         poll extraction, auto-advance when ready
/listing/[id]/review     edit every field, flags, marketplace toggles
/listing/[id]/publish    publish, per-platform job status
/listing/[id]            the full record, read-only
/(tabs)/dashboard        all items, status chips, activation metric
/(tabs)/settings         connections, backend info
```

**State.** TanStack Query owns anything the server owns — items, listings, jobs —
so there is exactly one copy of it and no sync code. Zustand holds only local UI
state: session, in-progress photos, marketplace selection. Polling intervals stop
themselves once a status reaches a terminal value.

**Compression is on-device and deliberate.** Phone cameras produce multi-megabyte
images; downscaling to 1280px / JPEG 0.8 before upload is the difference between
a 6MB upload and a 300KB one, and upload time is the largest controllable chunk
of time-to-first-listing. The vision model gains nothing from the extra pixels.

**Design.** The motif is the garment swing tag — hairline border, a punched hole,
monospace field labels set like care-label print (`BRAND` / `SIZE` /
`COMPOSITION`). All the boldness is spent there; everything else stays quiet.
Tokens live in `app/src/theme/tokens.ts` and nothing hard-codes a colour.

Every screen handles empty, loading and error in the interface's own voice.
Errors never apologise and are never vague — they say what happened and what to
do. An empty screen carries the action that fills it.

---

## 7. Storage

| | Demo | Production |
|---|---|---|
| Database | SQLite via Prisma | Postgres — one line in `schema.prisma` |
| Images | Local disk, served from `/uploads` | S3 + CloudFront, presigned PUT from the phone |
| Listing | JSON string column | Same, or `jsonb` |

The listing is stored as a JSON string rather than a `Json` column specifically so
the Postgres migration stays a one-line change. It's re-validated with Zod on the
way out, so a schema change that orphans stored rows surfaces as a null listing
rather than a malformed object reaching the app.

Images going to disk is the one that matters most in practice: **eBay fetches
photos from the URL you give it**, so a `localhost` `PUBLIC_BASE_URL` is invisible
to eBay's servers. The eBay adapter checks for this and blocks with an
explanation rather than letting eBay return an opaque image error.

---

## 8. Security

- **The OpenAI key exists only in `server/.env`.** Nothing in `/app` reads it,
  and there is no code path that sends it to a client.
- **Every item query is scoped to the caller** (`loadItem` filters by `userId`),
  so one seller cannot read another's items by guessing an ID.
- **Bearer token in the device keychain** via `expo-secure-store`.
- Uploads are capped by count, size and MIME type.

Auth itself is the main stub: email in, opaque random token out, no verification
and no expiry. It's shaped like a bearer token so the swap touches only
`middleware/auth.ts` and the signup route. `// PROD:` magic link or OAuth issuing
a signed, expiring JWT.

---

## 9. Known gaps

Listed because a demo that hides its edges is harder to trust than one that
doesn't.

- **Pricing doesn't recompute after edits.** Correcting an unknown brand to a
  real one should change the price, and currently doesn't — the reasoning text
  can end up contradicting the corrected brand.
- **The generating screen's four progress steps are decorative.** The backend
  makes one call and reports one status; the steps don't reflect real progress.
- **Vinted's brand catalogue is a stub list** of ~50 names rather than the live
  catalogue endpoint.
- **eBay categories are a hard-coded map.** Production should resolve them
  through the Taxonomy API's `getCategorySuggestions`.
- **No rate limiting** on any endpoint.
- **The job runner is single-process.** Two server instances would both poll the
  same queued rows.
