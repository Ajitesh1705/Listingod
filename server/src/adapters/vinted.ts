import type { Listing, ValidationResult } from "@listingflow/shared";
import {
  isKnown,
  knownText,
  simulateNetwork,
  truncate,
  type MarketplaceAdapter,
  type PublishContext,
} from "./types.ts";

/**
 * Vinted has NO official public listing API. There is no documented, sanctioned
 * way for a third party to create a listing on a seller's behalf — real-world
 * tools do it by driving an authenticated browser session, which is fragile,
 * rate-limited, and against Vinted's terms.
 *
 * PROD: the honest options are (a) a Vinted Pro / API partnership if one becomes
 * available, or (b) a "prepare and hand off" flow where we generate the listing
 * and deep-link the seller into Vinted's own upload form with the fields
 * pre-filled. `publish` below is simulated; everything above it — the brand
 * catalogue check, the required-field set, the copy register — is real and is
 * what makes either path work.
 */

const VINTED_TITLE_MAX = 60;
const VINTED_DESCRIPTION_MAX = 1000;

/**
 * Vinted only accepts brands from its own catalogue; a free-text brand it
 * doesn't recognise is dropped, which quietly kills the listing's searchability.
 * PROD: back this with the live brand catalogue endpoint instead of a stub list.
 */
const KNOWN_BRANDS = new Set(
  [
    "adidas", "arket", "asos", "barbour", "bershka", "burberry", "carhartt",
    "cos", "champion", "converse", "diesel", "dr. martens", "everlane",
    "fred perry", "gap", "ganni", "h&m", "hollister", "jack wills", "levi's",
    "lululemon", "mango", "marks & spencer", "massimo dutti", "monki",
    "new balance", "next", "nike", "north face", "oasis", "patagonia",
    "pull&bear", "puma", "ralph lauren", "reebok", "reiss", "reformation",
    "river island", "stradivarius", "superdry", "the north face", "tommy hilfiger",
    "topshop", "uniqlo", "urban outfitters", "vans", "warehouse", "weekday",
    "whistles", "zara",
  ].map((b) => b.toLowerCase()),
);

/** Vinted's own category tree, abbreviated. */
const CATEGORIES: Record<string, { id: string; path: string }> = {
  "coats & jackets": { id: "1206", path: "Women > Outerwear > Coats" },
  dresses: { id: "10", path: "Women > Clothing > Dresses" },
  knitwear: { id: "84", path: "Women > Clothing > Jumpers & sweaters" },
  tops: { id: "20", path: "Women > Clothing > Tops & t-shirts" },
  shirts: { id: "76", path: "Women > Clothing > Shirts & blouses" },
  jeans: { id: "257", path: "Women > Clothing > Jeans" },
  trousers: { id: "34", path: "Women > Clothing > Trousers" },
  skirts: { id: "12", path: "Women > Clothing > Skirts" },
  footwear: { id: "16", path: "Women > Shoes" },
};

const FALLBACK_CATEGORY = { id: "4", path: "Women > Clothing > Other" };

/** Vinted shows condition as a fixed five-point scale. */
const CONDITIONS = {
  new_with_tags: { id: "6", label: "New with tags" },
  excellent: { id: "1", label: "Very good" },
  good: { id: "2", label: "Good" },
  fair: { id: "3", label: "Satisfactory" },
} as const;

/**
 * Parcel size drives postage cost and is mandatory at upload. We infer it from
 * the garment type because the seller shouldn't have to think about it.
 */
export function inferParcelSize(listing: Listing): "small" | "medium" | "large" {
  const type = `${listing.garment_type} ${listing.subcategory}`.toLowerCase();
  // Checked small-first: "t-shirt" contains "shirt", and a tee is not a medium
  // parcel. Order matters more than the patterns themselves here.
  if (/(t-shirt|tshirt|tee\b|vest|cami|top\b|tops\b|scarf|belt|sock)/.test(type)) {
    return "small";
  }
  if (/(coat|jacket|parka|puffer|boot|knit|jumper|hoodie|blazer)/.test(type)) {
    return "large";
  }
  if (/(jean|trouser|dress|shirt|skirt|cardigan|sweatshirt)/.test(type)) {
    return "medium";
  }
  return "small";
}

export const vintedAdapter: MarketplaceAdapter = {
  key: "vinted",

  mapCategory(listing) {
    const key = listing.subcategory.trim().toLowerCase();
    return CATEGORIES[key] ?? FALLBACK_CATEGORY;
  },

  mapCondition(listing) {
    return CONDITIONS[listing.condition];
  },

  /**
   * Vinted buyers scan a dense grid, so the title is short and the description
   * is plain and factual — the platform's own register, no marketing voice.
   */
  formatCopy(listing) {
    const title = truncate(
      [
        isKnown(listing.brand) ? listing.brand.value : null,
        knownText(listing.garment_type),
        knownText(listing.color_primary),
      ]
        .filter((part): part is string => part !== null)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
      VINTED_TITLE_MAX,
    );

    const lines = [
      listing.description.split("\n")[0]?.trim() ?? "",
      "",
      `Size ${listing.size.as_labelled}${
        listing.size.normalized && listing.size.normalized !== listing.size.as_labelled
          ? ` (${listing.size.normalized})`
          : ""
      }`,
      isKnown(listing.material) ? listing.material.value : null,
      `Condition: ${CONDITIONS[listing.condition].label}. ${listing.condition_notes}`.trim(),
      ...(listing.defects.length
        ? ["", `Please note: ${listing.defects.join("; ")}.`]
        : []),
      "",
      "Happy to bundle. Posted within 1-2 days.",
    ].filter((line): line is string => line !== null);

    return {
      title,
      description: truncate(lines.join("\n"), VINTED_DESCRIPTION_MAX),
    };
  },

  validate(listing, context): ValidationResult {
    const missing: ValidationResult["missing"] = [];
    const warnings: ValidationResult["warnings"] = [];

    if (!isKnown(listing.brand)) {
      missing.push({
        field: "brand.value",
        message: "Vinted requires a brand. Use the label photo, or pick 'Other'.",
      });
    } else if (!KNOWN_BRANDS.has(listing.brand.value.trim().toLowerCase())) {
      // Not blocking — Vinted accepts it, it just won't be a catalogue brand.
      warnings.push({
        field: "brand.value",
        message: `"${listing.brand.value}" isn't in Vinted's brand catalogue. It'll list as unbranded and won't show in brand searches.`,
      });
    }

    if (!listing.size.as_labelled.trim() || listing.size.as_labelled.toLowerCase() === "unknown") {
      missing.push({
        field: "size.as_labelled",
        message: "Vinted requires a size. Check the care label photo.",
      });
    }

    if (!listing.subcategory.trim()) {
      missing.push({
        field: "subcategory",
        message: "Vinted requires a category.",
      });
    }

    if (listing.pricing.suggested <= 0) {
      missing.push({
        field: "pricing.suggested",
        message: "Vinted requires a price above £0.",
      });
    }

    if (context.photoCount === 0) {
      missing.push({
        field: "photos",
        message: "Vinted requires at least one photo.",
      });
    }

    if (listing.brand.needs_review) {
      warnings.push({
        field: "brand.value",
        message: "Brand is flagged for review — confirm it before publishing.",
      });
    }

    // Parcel size is mandatory at upload and drives postage. We always infer it,
    // but a large parcel on a cheap item eats the seller's margin.
    const parcel = inferParcelSize(listing);
    if (parcel === "large" && listing.pricing.suggested < 15) {
      warnings.push({
        field: "pricing.suggested",
        message: `Ships as a large parcel — postage will eat most of a £${listing.pricing.suggested} sale.`,
      });
    }

    return { marketplace: "vinted", ok: missing.length === 0, missing, warnings };
  },

  async publish(listing, context) {
    // PROD: no sanctioned API exists (see the file header). This stands in for
    // either a partner API or a pre-filled hand-off into Vinted's upload form.
    const { failed } = await simulateNetwork([2200, 4500], 0.08);
    if (failed) {
      return {
        ok: false,
        error: "Vinted session expired. Reconnect the account in Settings.",
      };
    }
    return {
      ok: true,
      externalId: `SIM-${300_000_000 + Math.floor(Math.random() * 99_999_999)}`,
      simulated: true,
    };
  },
};
