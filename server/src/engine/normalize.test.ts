import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Listing,
  TITLE_MAX_LENGTH,
  assertListingInvariants,
  normalizeListing,
} from "@listingflow/shared";

/**
 * These guard the seam between "what the model returned" and "what a buyer
 * reads". Every case here is one the live model actually produced.
 */

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    title: "Levi's Trucker Jacket Light Blue UK M",
    description: "Classic trucker jacket.",
    category: "Unisex",
    subcategory: "Coats & Jackets",
    brand: { value: "Levi's", confidence: 0.9, needs_review: false },
    garment_type: "Denim jacket",
    size: { as_labelled: "M", normalized: "UK M", confidence: 0.8, needs_review: false },
    color_primary: "Light blue",
    color_secondary: null,
    material: { value: "100% cotton", confidence: 0.9, needs_review: false },
    condition: "good",
    condition_notes: "Light wear.",
    measurements: { pit_to_pit: 54, length: 66, waist: null, inseam: null },
    defects: [],
    style_tags: ["casual"],
    keywords: ["jean jacket"],
    pricing: {
      suggested: 40,
      low: 30,
      high: 55,
      currency: "GBP",
      reasoning: "Heritage denim, good condition.",
    },
    ...overrides,
  };
}

describe("measurement normalisation", () => {
  it("keeps measurements that are physically plausible", () => {
    const result = normalizeListing(listing());
    assert.equal(result.measurements.pit_to_pit, 54);
    assert.equal(result.measurements.length, 66);
  });

  it("drops zeros — the model uses 0 to mean 'unknown'", () => {
    const result = normalizeListing(
      listing({ measurements: { pit_to_pit: 0, length: 0, waist: 0, inseam: 0 } }),
    );
    assert.deepEqual(result.measurements, {
      pit_to_pit: null,
      length: null,
      waist: null,
      inseam: null,
    });
  });

  it("drops physically impossible values rather than passing them to a buyer", () => {
    // Straight from a live run: a 124cm pit-to-pit is a 248cm chest, and a 15cm
    // inseam on a jacket is not a measurement of anything.
    const result = normalizeListing(
      listing({
        measurements: { pit_to_pit: 124, length: 108, waist: 62, inseam: 15 },
      }),
    );
    assert.equal(result.measurements.pit_to_pit, null);
    assert.equal(result.measurements.inseam, null);
    // These two are plausible and are kept — the filter is bounds, not paranoia.
    assert.equal(result.measurements.length, 108);
    assert.equal(result.measurements.waist, 62);
  });

  it("passes nulls through untouched", () => {
    const result = normalizeListing(
      listing({
        measurements: { pit_to_pit: null, length: null, waist: null, inseam: null },
      }),
    );
    assert.equal(result.measurements.pit_to_pit, null);
  });
});

describe("listing normalisation", () => {
  it("clamps confidences into 0..1", () => {
    const result = normalizeListing(
      listing({
        brand: { value: "Levi's", confidence: 4.2, needs_review: false },
        material: { value: "Cotton", confidence: -1, needs_review: false },
      }),
    );
    assert.equal(result.brand.confidence, 1);
    assert.equal(result.material.confidence, 0);
  });

  it("truncates titles to the marketplace limit", () => {
    const result = normalizeListing(listing({ title: "x".repeat(200) }));
    assert.equal(result.title.length, TITLE_MAX_LENGTH);
  });
});

describe("listing invariants", () => {
  it("accepts a well-formed listing", () => {
    assert.deepEqual(assertListingInvariants(listing()), []);
  });

  it("rejects pricing that isn't ordered low <= suggested <= high", () => {
    const problems = assertListingInvariants(
      listing({
        pricing: { ...listing().pricing, low: 90, suggested: 40, high: 55 },
      }),
    );
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /low <= suggested <= high/);
  });

  it("rejects negative prices", () => {
    const problems = assertListingInvariants(
      listing({ pricing: { ...listing().pricing, low: -5, suggested: -1 } }),
    );
    assert.ok(problems.some((p) => p.includes("negative")));
  });
});
