import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  issuesByField,
  parsePrice,
  validateListing,
  type Listing,
} from "@listingflow/shared";

/**
 * These rules are shared by the review screen and the PATCH endpoint, so a break
 * here breaks both at once. That's the point of testing them in one place.
 */

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    title: "Levi's Trucker Jacket Light Blue UK M",
    description:
      "Classic Levi's trucker jacket in a light wash. Lightly worn with no flaws.",
    category: "Unisex",
    subcategory: "Coats & Jackets",
    brand: { value: "Levi's", confidence: 0.9, needs_review: false },
    garment_type: "Denim jacket",
    size: { as_labelled: "M", normalized: "UK M", confidence: 0.9, needs_review: false },
    color_primary: "Light blue",
    color_secondary: null,
    material: { value: "100% cotton", confidence: 0.9, needs_review: false },
    condition: "good",
    condition_notes: "Light wear at the cuffs.",
    measurements: { pit_to_pit: 54, length: 66, waist: null, inseam: null },
    defects: [],
    style_tags: ["casual"],
    keywords: ["jean jacket"],
    pricing: {
      suggested: 40,
      low: 30,
      high: 55,
      currency: "GBP",
      reasoning: "Heritage denim in good condition.",
    },
    ...overrides,
  };
}

const fieldsOf = (l: Listing) => validateListing(l).map((i) => i.field);

describe("validateListing", () => {
  it("passes a complete listing", () => {
    assert.deepEqual(validateListing(listing()), []);
  });

  it("rejects an empty title and an over-long one", () => {
    assert.ok(fieldsOf(listing({ title: "   " })).includes("title"));
    assert.ok(fieldsOf(listing({ title: "x".repeat(81) })).includes("title"));
  });

  it("treats the model's 'Unknown' as missing, not as a value", () => {
    const fields = fieldsOf(
      listing({ brand: { value: "Unknown", confidence: 0, needs_review: true } }),
    );
    assert.ok(fields.includes("brand.value"));
  });

  it("requires the fields every marketplace asks for", () => {
    const fields = fieldsOf(
      listing({
        garment_type: "",
        subcategory: "",
        color_primary: "",
        size: { as_labelled: "", normalized: "", confidence: 0, needs_review: true },
      }),
    );
    for (const field of [
      "garment_type",
      "subcategory",
      "color_primary",
      "size.as_labelled",
    ]) {
      assert.ok(fields.includes(field), `expected ${field}`);
    }
  });

  it("rejects a description too short to help a buyer", () => {
    assert.ok(fieldsOf(listing({ description: "nice" })).includes("description"));
  });

  it("rejects prices at or below zero", () => {
    const fields = fieldsOf(
      listing({ pricing: { ...listing().pricing, suggested: 0, low: 0 } }),
    );
    assert.ok(fields.includes("pricing.suggested"));
  });

  it("rejects a price outside its own range", () => {
    const fields = fieldsOf(
      listing({ pricing: { ...listing().pricing, suggested: 500 } }),
    );
    assert.ok(fields.includes("pricing.suggested"));
  });

  it("catches a stray digit rather than letting £40000 through", () => {
    const fields = fieldsOf(
      listing({
        pricing: { ...listing().pricing, suggested: 400_000, high: 400_000 },
      }),
    );
    assert.ok(fields.includes("pricing.suggested"));
  });

  it("rejects NaN prices instead of reporting them as £0", () => {
    const issues = validateListing(
      listing({ pricing: { ...listing().pricing, suggested: Number.NaN } }),
    );
    assert.ok(issues.some((i) => i.message.includes("must be a number")));
  });

  it("rejects implausible measurements the seller typed by hand", () => {
    const fields = fieldsOf(
      listing({
        measurements: { pit_to_pit: 400, length: 66, waist: null, inseam: null },
      }),
    );
    assert.ok(fields.includes("measurements.pit_to_pit"));
  });

  it("accepts null measurements — not measuring is the normal case", () => {
    const issues = validateListing(
      listing({
        measurements: { pit_to_pit: null, length: null, waist: null, inseam: null },
      }),
    );
    assert.deepEqual(issues, []);
  });

  it("gives every issue an actionable message", () => {
    const issues = validateListing(
      listing({ title: "", description: "", color_primary: "" }),
    );
    assert.ok(issues.length >= 3);
    for (const issue of issues) {
      assert.ok(issue.message.length > 10, issue.field);
      assert.ok(!/^(error|invalid)$/i.test(issue.message));
    }
  });

  it("keeps only the first message per field", () => {
    const map = issuesByField([
      { field: "title", message: "first" },
      { field: "title", message: "second" },
    ]);
    assert.equal(map.get("title"), "first");
  });
});

describe("parsePrice", () => {
  it("accepts what people actually type", () => {
    assert.equal(parsePrice("24.50"), 24.5);
    assert.equal(parsePrice("£24.50"), 24.5);
    assert.equal(parsePrice(" 1,000 "), 1000);
    assert.equal(parsePrice("40"), 40);
  });

  it("returns null for text rather than silently becoming 0", () => {
    // The old `Number(v) || 0` turned "twenty" into 0, which then failed with a
    // baffling "set a price above £0" instead of "that isn't a number".
    assert.equal(parsePrice("twenty"), null);
    assert.equal(parsePrice("12abc"), null);
    assert.equal(parsePrice(""), null);
  });
});
