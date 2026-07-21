import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Listing } from "@listingflow/shared";
import { ebayAdapter } from "./ebay.ts";
import { vintedAdapter, inferParcelSize } from "./vinted.ts";
import { depopAdapter } from "./depop.ts";
import { allAdapters, mapListing } from "./index.ts";

const CONTEXT = { itemId: "item_1", photoCount: 4 };

function listing(overrides: Partial<Listing> = {}): Listing {
  return {
    title: "Barbour Beadnell Waxed Jacket Olive UK 12",
    description:
      "Classic Barbour Beadnell in olive waxed cotton.\nLightly worn, wax still even.",
    category: "Womenswear",
    subcategory: "Coats & Jackets",
    brand: { value: "Barbour", confidence: 0.95, needs_review: false },
    garment_type: "Waxed Jacket",
    size: {
      as_labelled: "UK 12",
      normalized: "UK 12",
      confidence: 0.9,
      needs_review: false,
    },
    color_primary: "Olive",
    color_secondary: null,
    material: {
      value: "100% waxed cotton",
      confidence: 0.88,
      needs_review: false,
    },
    condition: "good",
    condition_notes: "Light wear to cuffs, no tears.",
    measurements: { pit_to_pit: 52, length: 71, waist: null, inseam: null },
    defects: ["small scuff on left cuff"],
    style_tags: ["workwear", "countrycore"],
    keywords: ["wax jacket", "field jacket"],
    pricing: {
      suggested: 85,
      low: 65,
      high: 110,
      currency: "GBP",
      reasoning: "Heritage brand, classic cut, light wear.",
    },
    ...overrides,
  };
}

describe("every adapter", () => {
  for (const adapter of allAdapters()) {
    it(`${adapter.key}: maps a complete listing and passes validation`, () => {
      const result = adapter.validate(listing(), CONTEXT);
      assert.equal(result.ok, true, JSON.stringify(result.missing));
      assert.equal(result.marketplace, adapter.key);

      const mapped = mapListing(adapter, listing());
      assert.ok(mapped.categoryId.length > 0);
      assert.ok(mapped.conditionId.length > 0);
      assert.ok(mapped.title.length > 0);
      assert.ok(mapped.description.length > 0);
    });

    it(`${adapter.key}: blocks publish when there are no photos`, () => {
      const result = adapter.validate(listing(), { ...CONTEXT, photoCount: 0 });
      assert.equal(result.ok, false);
      assert.ok(result.missing.some((m) => m.field === "photos"));
    });

    it(`${adapter.key}: blocks publish at £0`, () => {
      const priced = listing({
        pricing: { ...listing().pricing, suggested: 0, low: 0 },
      });
      const result = adapter.validate(priced, CONTEXT);
      assert.equal(result.ok, false);
      assert.ok(result.missing.some((m) => m.field === "pricing.suggested"));
    });

    it(`${adapter.key}: every blocking message names what to do`, () => {
      const empty = listing({
        brand: { value: "Unknown", confidence: 0, needs_review: true },
        size: {
          as_labelled: "Unknown",
          normalized: "",
          confidence: 0,
          needs_review: true,
        },
        color_primary: "",
        garment_type: "",
        subcategory: "",
      });
      const result = adapter.validate(empty, { ...CONTEXT, photoCount: 0 });
      assert.equal(result.ok, false);
      for (const problem of result.missing) {
        assert.ok(problem.message.length > 10, problem.field);
        assert.ok(problem.field.length > 0);
      }
    });
  }
});

describe("eBay", () => {
  it("keeps titles inside the 80-character limit", () => {
    const long = listing({
      brand: {
        value: "A Very Long Heritage Outerwear Brand Name Indeed",
        confidence: 1,
        needs_review: false,
      },
      garment_type: "Quilted Waxed Cotton Field Jacket With Corduroy Collar",
      color_primary: "Sage Olive Green",
    });
    const { title } = ebayAdapter.formatCopy(long);
    assert.ok(title.length <= 80, `${title.length}: ${title}`);
    assert.ok(!title.endsWith(" "));
  });

  it("requires the item specifics the Inventory API enforces", () => {
    const result = ebayAdapter.validate(
      listing({ color_primary: "" }),
      CONTEXT,
    );
    assert.equal(result.ok, false);
    assert.ok(result.missing.some((m) => m.field === "color_primary"));
  });

  it("maps condition to eBay's numeric enum", () => {
    assert.equal(
      ebayAdapter.mapCondition(listing({ condition: "new_with_tags" })).id,
      "1000",
    );
    assert.equal(ebayAdapter.mapCondition(listing({ condition: "fair" })).id, "3000");
  });

  it("falls back to a real category and warns when the subcategory is unknown", () => {
    const odd = listing({ subcategory: "Kimonos" });
    assert.ok(ebayAdapter.mapCategory(odd).id.length > 0);
    const result = ebayAdapter.validate(odd, CONTEXT);
    assert.ok(result.warnings.some((w) => w.field === "subcategory"));
  });

  it("puts measurements and defects into the description", () => {
    const { description } = ebayAdapter.formatCopy(listing());
    assert.match(description, /pit to pit: 52cm/);
    assert.match(description, /small scuff on left cuff/);
  });
});

describe("Vinted", () => {
  it("blocks publish when the brand is unknown", () => {
    const result = vintedAdapter.validate(
      listing({ brand: { value: "Unknown", confidence: 0, needs_review: true } }),
      CONTEXT,
    );
    assert.equal(result.ok, false);
    assert.ok(result.missing.some((m) => m.field === "brand.value"));
  });

  it("blocks publish when the size is unknown", () => {
    const result = vintedAdapter.validate(
      listing({
        size: { as_labelled: "", normalized: "", confidence: 0, needs_review: true },
      }),
      CONTEXT,
    );
    assert.equal(result.ok, false);
    assert.ok(result.missing.some((m) => m.field === "size.as_labelled"));
  });

  it("warns, but does not block, on a brand outside the catalogue", () => {
    const result = vintedAdapter.validate(
      listing({
        brand: { value: "Obscure Atelier", confidence: 0.9, needs_review: false },
      }),
      CONTEXT,
    );
    assert.equal(result.ok, true);
    assert.ok(
      result.warnings.some((w) => w.message.includes("brand catalogue")),
      JSON.stringify(result.warnings),
    );
  });

  it("keeps titles short for the grid", () => {
    assert.ok(vintedAdapter.formatCopy(listing()).title.length <= 60);
  });

  it("infers parcel size from the garment", () => {
    assert.equal(inferParcelSize(listing()), "large");
    assert.equal(
      inferParcelSize(listing({ garment_type: "T-Shirt", subcategory: "Tops" })),
      "small",
    );
  });
});

describe("Depop", () => {
  it("generates at most five hashtags, deduplicated", () => {
    const { description } = depopAdapter.formatCopy(
      listing({
        style_tags: ["workwear", "workwear", "y2k", "grunge"],
        keywords: ["wax jacket", "field jacket", "outdoors", "vintage"],
      }),
    );
    const tags = description.match(/#\w+/g) ?? [];
    assert.ok(tags.length > 0 && tags.length <= 5, tags.join(" "));
    assert.equal(new Set(tags).size, tags.length);
  });

  it("writes in lower-case casual register, not eBay's spec sheet", () => {
    const { description } = depopAdapter.formatCopy(listing());
    assert.ok(!description.includes("ITEM SPECIFICS"));
    assert.match(description, /size uk 12/);
  });

  it("keeps titles inside its shorter limit", () => {
    assert.ok(depopAdapter.formatCopy(listing()).title.length <= 65);
  });
});

describe("copy differs per platform", () => {
  it("does not emit the same description three times", () => {
    const descriptions = allAdapters().map(
      (a) => a.formatCopy(listing()).description,
    );
    assert.equal(new Set(descriptions).size, 3);
  });
});
