import { z } from "zod";

/**
 * The marketplace-agnostic listing. This is the contract between the extraction
 * engine, the app's review screen, and every marketplace adapter.
 *
 * IMPORTANT — this schema is fed to OpenAI Structured Outputs in strict mode, so
 * it must stay inside the supported JSON Schema subset:
 *   - every object property is required (use `.nullable()`, never `.optional()`)
 *   - no numeric `minimum`/`maximum`, no string `format`/`pattern`
 *   - `additionalProperties: false` everywhere (the zod helper emits this for us)
 * Range checks that strict mode can't express live in `assertListingInvariants`.
 */

export const CONDITIONS = [
  "new_with_tags",
  "excellent",
  "good",
  "fair",
] as const;

export const Condition = z.enum(CONDITIONS);
export type Condition = z.infer<typeof Condition>;

/**
 * A value the model extracted, plus how sure it is. `needs_review` is what the
 * review screen flags — the model is instructed to set it whenever it inferred
 * rather than read the value off the garment or its label.
 */
export const FieldConfidence = z.object({
  value: z.string(),
  confidence: z.number(),
  needs_review: z.boolean(),
});
export type FieldConfidence = z.infer<typeof FieldConfidence>;

export const SizeField = z.object({
  as_labelled: z.string(),
  normalized: z.string(),
  confidence: z.number(),
  needs_review: z.boolean(),
});
export type SizeField = z.infer<typeof SizeField>;

/** Centimetres. Null means "not derivable from these photos" — never guessed. */
export const Measurements = z.object({
  pit_to_pit: z.number().nullable(),
  length: z.number().nullable(),
  waist: z.number().nullable(),
  inseam: z.number().nullable(),
});
export type Measurements = z.infer<typeof Measurements>;

export const Pricing = z.object({
  suggested: z.number(),
  low: z.number(),
  high: z.number(),
  currency: z.string(),
  reasoning: z.string(),
});
export type Pricing = z.infer<typeof Pricing>;

export const Listing = z.object({
  /** Keyword-front-loaded, <= 80 chars. Enforced by prompt, checked on parse. */
  title: z.string(),
  description: z.string(),
  category: z.string(),
  subcategory: z.string(),
  brand: FieldConfidence,
  garment_type: z.string(),
  size: SizeField,
  color_primary: z.string(),
  color_secondary: z.string().nullable(),
  /** Fabric composition, read off the care label when one is photographed. */
  material: FieldConfidence,
  condition: Condition,
  condition_notes: z.string(),
  measurements: Measurements,
  /** Honest flaw disclosure. Empty array means "no visible defects". */
  defects: z.array(z.string()),
  style_tags: z.array(z.string()),
  keywords: z.array(z.string()),
  pricing: Pricing,
});
export type Listing = z.infer<typeof Listing>;

export const TITLE_MAX_LENGTH = 80;

/**
 * Physically plausible ranges for a garment laid flat, in cm.
 *
 * A vision model cannot measure — there is no tape in the photo — but asked for a
 * number it will supply one, and it fails in both directions: 0 as a stand-in for
 * "unknown", or a confident invention like a 124cm pit-to-pit (a 248cm chest) or
 * a 15cm inseam on a jacket. The first is obviously wrong; the second is the
 * dangerous one, because it looks like data and reaches the buyer as fact.
 *
 * So measurements are treated as untrusted: anything outside these bounds becomes
 * null, and the listing simply doesn't claim a measurement. A missing measurement
 * costs a question from the buyer. A wrong one costs a return.
 */
export const MEASUREMENT_BOUNDS: Record<keyof Measurements, [number, number]> = {
  pit_to_pit: [25, 75],
  length: [25, 170],
  waist: [20, 70],
  inseam: [45, 95],
};

function plausible(field: keyof Measurements, value: number | null): number | null {
  if (value === null) return null;
  const [min, max] = MEASUREMENT_BOUNDS[field];
  return value >= min && value <= max ? value : null;
}

/**
 * The checks strict-mode JSON Schema can't carry. Runs after parsing so a
 * confidence of 4.2 or a negative price surfaces as a real error instead of
 * quietly reaching the review screen.
 */
export function assertListingInvariants(listing: Listing): string[] {
  const problems: string[] = [];

  const confidences: Array<[string, number]> = [
    ["brand.confidence", listing.brand.confidence],
    ["material.confidence", listing.material.confidence],
    ["size.confidence", listing.size.confidence],
  ];
  for (const [path, value] of confidences) {
    if (!(value >= 0 && value <= 1)) {
      problems.push(`${path} must be between 0 and 1, got ${value}`);
    }
  }

  const { low, suggested, high } = listing.pricing;
  if (low < 0 || suggested < 0 || high < 0) {
    problems.push("pricing values must not be negative");
  }
  if (low > suggested || suggested > high) {
    problems.push(
      `pricing must satisfy low <= suggested <= high, got ${low}/${suggested}/${high}`,
    );
  }

  return problems;
}

/** Clamp rather than reject — a slightly out-of-range confidence isn't worth failing an extraction over. */
export function normalizeListing(listing: Listing): Listing {
  const clamp = (n: number) => Math.min(1, Math.max(0, n));

  return {
    ...listing,
    title: listing.title.slice(0, TITLE_MAX_LENGTH),
    measurements: {
      pit_to_pit: plausible("pit_to_pit", listing.measurements.pit_to_pit),
      length: plausible("length", listing.measurements.length),
      waist: plausible("waist", listing.measurements.waist),
      inseam: plausible("inseam", listing.measurements.inseam),
    },
    brand: { ...listing.brand, confidence: clamp(listing.brand.confidence) },
    material: {
      ...listing.material,
      confidence: clamp(listing.material.confidence),
    },
    size: { ...listing.size, confidence: clamp(listing.size.confidence) },
  };
}
