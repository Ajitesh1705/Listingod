import type { Listing, ValidationResult } from "@listingflow/shared";
import {
  isKnown,
  knownText,
  simulateNetwork,
  truncate,
  type MarketplaceAdapter,
} from "./types.ts";

/**
 * Depop has NO official public listing API either — same reality as Vinted. Real
 * third-party tools drive an authenticated session, which is fragile and against
 * Depop's terms.
 *
 * PROD: same two honest routes — a partner/Depop-for-business integration if one
 * opens up, or generate-and-hand-off with a deep link into Depop's own upload
 * flow. The mapping and copy work below is what makes either route viable.
 */

const DEPOP_TITLE_MAX = 65;
const DEPOP_DESCRIPTION_MAX = 1000;
/** Depop indexes up to 5 hashtags; more are ignored and read as spam. */
const MAX_HASHTAGS = 5;

const CATEGORIES: Record<string, { id: string; path: string }> = {
  "coats & jackets": { id: "womens-outerwear", path: "Womenswear > Outerwear" },
  dresses: { id: "womens-dresses", path: "Womenswear > Dresses" },
  knitwear: { id: "womens-knitwear", path: "Womenswear > Tops > Knitwear" },
  tops: { id: "womens-tops", path: "Womenswear > Tops" },
  shirts: { id: "womens-shirts", path: "Womenswear > Tops > Shirts" },
  jeans: { id: "womens-jeans", path: "Womenswear > Bottoms > Jeans" },
  trousers: { id: "womens-trousers", path: "Womenswear > Bottoms > Trousers" },
  skirts: { id: "womens-skirts", path: "Womenswear > Bottoms > Skirts" },
  footwear: { id: "womens-shoes", path: "Womenswear > Shoes" },
};

const FALLBACK_CATEGORY = { id: "womens-other", path: "Womenswear > Other" };

/** Depop's condition vocabulary is shorter and more casual than eBay's. */
const CONDITIONS = {
  new_with_tags: { id: "brand_new", label: "Brand new" },
  excellent: { id: "like_new", label: "Like new" },
  good: { id: "used_good", label: "Used - good" },
  fair: { id: "used_fair", label: "Used - fair" },
} as const;

function toHashtag(term: string): string {
  return `#${term.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}

export const depopAdapter: MarketplaceAdapter = {
  key: "depop",

  mapCategory(listing) {
    return CATEGORIES[listing.subcategory.trim().toLowerCase()] ?? FALLBACK_CATEGORY;
  },

  mapCondition(listing) {
    return CONDITIONS[listing.condition];
  },

  /**
   * Depop discovery is hashtag- and style-driven, and the register is a person
   * talking, not a shop. Short lines, lower case, style words over spec sheets.
   */
  formatCopy(listing) {
    const title = truncate(
      [
        isKnown(listing.brand) ? listing.brand.value : null,
        knownText(listing.garment_type),
        knownText(listing.style_tags[0]) ?? knownText(listing.color_primary),
      ]
        .filter((part): part is string => part !== null)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
      DEPOP_TITLE_MAX,
    );

    const hashtags = [
      ...listing.style_tags,
      ...listing.keywords,
      isKnown(listing.brand) ? listing.brand.value : null,
    ]
      .filter((t): t is string => Boolean(t))
      .map(toHashtag)
      .filter((tag, index, all) => tag.length > 2 && all.indexOf(tag) === index)
      .slice(0, MAX_HASHTAGS);

    const opener = listing.description.split("\n")[0]?.trim() ?? "";
    const lines = [
      opener,
      "",
      `size ${(listing.size.normalized || listing.size.as_labelled).toLowerCase()}`,
      `${CONDITIONS[listing.condition].label.toLowerCase()} — ${listing.condition_notes}`,
      ...(listing.defects.length ? [`heads up: ${listing.defects.join(", ")}`] : []),
      "",
      hashtags.join(" "),
    ];

    return {
      title,
      description: truncate(lines.join("\n").trim(), DEPOP_DESCRIPTION_MAX),
    };
  },

  validate(listing, context): ValidationResult {
    const missing: ValidationResult["missing"] = [];
    const warnings: ValidationResult["warnings"] = [];

    if (context.photoCount === 0) {
      missing.push({ field: "photos", message: "Depop requires at least one photo." });
    }

    if (listing.pricing.suggested <= 0) {
      missing.push({
        field: "pricing.suggested",
        message: "Depop requires a price above £0.",
      });
    }

    if (!listing.subcategory.trim()) {
      missing.push({ field: "subcategory", message: "Depop requires a category." });
    }

    if (!listing.size.as_labelled.trim() || listing.size.as_labelled.toLowerCase() === "unknown") {
      missing.push({
        field: "size.as_labelled",
        message: "Depop requires a size.",
      });
    }

    // Depop's feed is visual before it is textual — one photo genuinely underperforms.
    if (context.photoCount < 4) {
      warnings.push({
        field: "photos",
        message: "Depop sellers do best with 4+ photos including a styled shot.",
      });
    }

    if (listing.style_tags.length === 0 && listing.keywords.length === 0) {
      warnings.push({
        field: "style_tags",
        message: "No hashtags to generate — Depop discovery leans on them heavily.",
      });
    }

    return { marketplace: "depop", ok: missing.length === 0, missing, warnings };
  },

  async publish() {
    // PROD: no sanctioned API (see file header).
    const { failed } = await simulateNetwork([1500, 3200], 0.05);
    if (failed) {
      return { ok: false, error: "Depop upload timed out. Try publishing again." };
    }
    return {
      ok: true,
      externalId: `SIM-${Math.random().toString(36).slice(2, 12)}`,
      simulated: true,
    };
  },
};
