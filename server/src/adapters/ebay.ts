import type { Listing, PublishResult, ValidationResult } from "@listingflow/shared";
import { config } from "../config.ts";
import { EbayApiError, ebayFetch, isEbayConfigured } from "./ebay-api.ts";
import {
  isKnown,
  knownText,
  simulateNetwork,
  truncate,
  type MarketplaceAdapter,
  type PublishContext,
} from "./types.ts";

/**
 * eBay is the only one of the three with a real public write API: the Sell
 * Inventory API (createOrReplaceInventoryItem -> createOffer -> publishOffer).
 * That API is strict in ways the other two aren't — it wants a numeric
 * categoryId, an enum conditionId, category-specific "item specifics" (aspects),
 * and three business policy IDs on the seller's account.
 *
 * PROD: replace `publish` with the real three-call sequence against
 * api.ebay.com/sell/inventory/v1, authorised by a user OAuth token with the
 * sell.inventory scope. `validate` below already encodes the preconditions that
 * API enforces, so nothing about the review screen changes when it's swapped in.
 */

const EBAY_TITLE_MAX = 80;

/** PROD: resolve live via the Taxonomy API (getCategorySuggestions). */
const CATEGORY_IDS: Record<string, { id: string; path: string }> = {
  "coats & jackets": {
    id: "63862",
    path: "Clothes, Shoes & Accessories > Women's Coats, Jackets & Waistcoats",
  },
  dresses: { id: "63861", path: "Clothes, Shoes & Accessories > Women's Dresses" },
  knitwear: {
    id: "63866",
    path: "Clothes, Shoes & Accessories > Women's Jumpers & Cardigans",
  },
  tops: { id: "53159", path: "Clothes, Shoes & Accessories > Women's Tops & Shirts" },
  shirts: { id: "57990", path: "Clothes, Shoes & Accessories > Men's Casual Shirts" },
  jeans: { id: "11554", path: "Clothes, Shoes & Accessories > Women's Jeans" },
  trousers: {
    id: "63863",
    path: "Clothes, Shoes & Accessories > Women's Trousers",
  },
  skirts: { id: "63864", path: "Clothes, Shoes & Accessories > Women's Skirts" },
  footwear: { id: "3034", path: "Clothes, Shoes & Accessories > Women's Shoes" },
};

const FALLBACK_CATEGORY = {
  id: "15724",
  path: "Clothes, Shoes & Accessories > Women's Clothing",
};

/** eBay's fixed condition enum for apparel. */
const CONDITION_IDS = {
  new_with_tags: { id: "1000", label: "New with tags" },
  excellent: { id: "3000", label: "Used - Excellent" },
  good: { id: "3000", label: "Used - Good" },
  fair: { id: "3000", label: "Used - Acceptable" },
} as const;

/**
 * Aspects eBay requires for apparel categories. A listing missing one of these
 * is rejected by createOffer, so we block before the seller ever taps publish.
 */
const REQUIRED_ASPECTS: Array<{
  field: string;
  label: string;
  read: (l: Listing) => string;
}> = [
  { field: "brand.value", label: "Brand", read: (l) => l.brand.value },
  { field: "size.as_labelled", label: "Size", read: (l) => l.size.as_labelled },
  { field: "color_primary", label: "Colour", read: (l) => l.color_primary },
  { field: "garment_type", label: "Type", read: (l) => l.garment_type },
];

export const ebayAdapter: MarketplaceAdapter = {
  key: "ebay",

  mapCategory(listing) {
    const key = listing.subcategory.trim().toLowerCase();
    return CATEGORY_IDS[key] ?? matchLoosely(key) ?? FALLBACK_CATEGORY;
  },

  mapCondition(listing) {
    return CONDITION_IDS[listing.condition];
  },

  /**
   * eBay search is literal keyword matching over the title, so the title carries
   * the weight and the description is formal and specification-led.
   */
  formatCopy(listing) {
    const titleParts = [
      isKnown(listing.brand) ? listing.brand.value : null,
      knownText(listing.garment_type),
      knownText(listing.color_primary),
      knownText(listing.size.normalized) ?? knownText(listing.size.as_labelled),
    ].filter((part): part is string => part !== null);

    const title = truncate(
      titleParts.join(" ").replace(/\s+/g, " ").trim(),
      EBAY_TITLE_MAX,
    );

    const specs = [
      ["Brand", isKnown(listing.brand) ? listing.brand.value : "Unbranded"],
      ["Type", listing.garment_type],
      ["Size", listing.size.as_labelled],
      ["Colour", listing.color_primary],
      isKnown(listing.material) ? ["Material", listing.material.value] : null,
      ["Condition", CONDITION_IDS[listing.condition].label],
    ].filter((row): row is [string, string] => row !== null);

    const measurements = Object.entries(listing.measurements)
      .filter((entry): entry is [string, number] => entry[1] !== null)
      .map(([name, cm]) => `${name.replace(/_/g, " ")}: ${cm}cm`);

    const description = [
      listing.description.trim(),
      "",
      "ITEM SPECIFICS",
      ...specs.map(([label, value]) => `${label}: ${value}`),
      ...(measurements.length
        ? ["", "MEASUREMENTS (approx, laid flat)", ...measurements]
        : []),
      ...(listing.defects.length
        ? ["", "CONDITION NOTES", ...listing.defects.map((d) => `- ${d}`)]
        : []),
      "",
      "Dispatched within 1 working day. Returns accepted within 30 days.",
    ].join("\n");

    return { title, description };
  },

  validate(listing, context): ValidationResult {
    const missing: ValidationResult["missing"] = [];
    const warnings: ValidationResult["warnings"] = [];

    for (const aspect of REQUIRED_ASPECTS) {
      const value = aspect.read(listing).trim();
      if (!value || value.toLowerCase() === "unknown") {
        missing.push({
          field: aspect.field,
          message: `eBay requires ${aspect.label} as an item specific for this category.`,
        });
      }
    }

    if (context.photoCount === 0) {
      missing.push({
        field: "photos",
        message: "eBay requires at least one photo.",
      });
    }

    // eBay downloads images from the URLs we hand it, from its own servers. A
    // localhost URL resolves to eBay's machine, not ours, so the listing fails
    // with an opaque image error. Better to say so here than to let eBay say it.
    if (isEbayConfigured() && !isPubliclyReachable(config.publicBaseUrl)) {
      missing.push({
        field: "photos",
        message:
          "eBay fetches photos by URL and can't reach localhost. Set PUBLIC_BASE_URL to a public address (a tunnel like ngrok works) and restart the server.",
      });
    }

    if (listing.pricing.suggested <= 0) {
      missing.push({
        field: "pricing.suggested",
        message: "Set a price above £0.",
      });
    }

    // Not blocking, but eBay truncates silently and sellers rarely notice.
    if (ebayAdapter.formatCopy(listing).title.length >= EBAY_TITLE_MAX) {
      warnings.push({
        field: "title",
        message: `Title is at eBay's ${EBAY_TITLE_MAX}-character limit and may be trimmed.`,
      });
    }

    if (context.photoCount < 3) {
      warnings.push({
        field: "photos",
        message: "Listings with 3+ photos sell noticeably faster on eBay.",
      });
    }

    if (!CATEGORY_IDS[listing.subcategory.trim().toLowerCase()]) {
      warnings.push({
        field: "subcategory",
        message: `No exact eBay category for "${listing.subcategory}" — using ${ebayAdapter.mapCategory(listing).path}.`,
      });
    }

    return { marketplace: "ebay", ok: missing.length === 0, missing, warnings };
  },

  /**
   * Real when credentials are present, simulated when they aren't. The two paths
   * return the same `PublishResult`, so the queue, the UI and the dashboard are
   * identical either way — the only difference is whether a listing exists on
   * eBay afterwards.
   */
  async publish(listing, context) {
    if (isEbayConfigured()) {
      return publishToEbay(listing, context);
    }
    const { failed } = await simulateNetwork([1800, 3600], 0.06);
    if (failed) {
      return {
        ok: false,
        error:
          "eBay rejected the offer: business policies not set on this account.",
      };
    }
    // eBay item numbers are 12 digits. Prefixed so a simulated reference can
    // never be mistaken for a real one — and deliberately NO externalUrl, because
    // a link to ebay.co.uk that 404s is worse than no link at all.
    return {
      ok: true,
      externalId: `SIM-${226_000_000_000 + Math.floor(Math.random() * 999_999_999)}`,
      simulated: true,
    };
  },
};

/**
 * The real sequence. Each step is separated so a failure names the step it
 * failed at — "eBay rejected the offer" and "eBay rejected the product" send the
 * seller to completely different fixes.
 */
async function publishToEbay(
  listing: Listing,
  context: PublishContext,
): Promise<PublishResult> {
  const sku = `LF-${context.itemId}`;
  const copy = ebayAdapter.formatCopy(listing);
  const category = ebayAdapter.mapCategory(listing);
  const condition = ebayAdapter.mapCondition(listing);

  try {
    // 1. The product. Idempotent — re-publishing the same item overwrites it.
    await ebayFetch(`/sell/inventory/v1/inventory_item/${sku}`, {
      method: "PUT",
      body: {
        availability: {
          shipToLocationAvailability: { quantity: 1 },
        },
        condition: EBAY_CONDITION_ENUM[listing.condition],
        conditionDescription: listing.condition_notes.slice(0, 1000),
        product: {
          title: copy.title,
          description: copy.description,
          aspects: buildAspects(listing),
          imageUrls: context.photoUrls ?? [],
        },
      },
    });
  } catch (error) {
    return { ok: false, error: describe(error, "eBay rejected the product") };
  }

  let offerId: string;
  try {
    // 2. The offer: price, category, and the three business policies.
    const offer = await ebayFetch<{ offerId: string }>("/sell/inventory/v1/offer", {
      method: "POST",
      body: {
        sku,
        marketplaceId: "EBAY_GB",
        format: "FIXED_PRICE",
        availableQuantity: 1,
        categoryId: category.id,
        merchantLocationKey: config.ebay.merchantLocationKey,
        pricingSummary: {
          price: {
            currency: listing.pricing.currency || "GBP",
            value: listing.pricing.suggested.toFixed(2),
          },
        },
        listingPolicies: {
          fulfillmentPolicyId: config.ebay.fulfillmentPolicyId,
          paymentPolicyId: config.ebay.paymentPolicyId,
          returnPolicyId: config.ebay.returnPolicyId,
        },
      },
    });
    offerId = offer.offerId;
  } catch (error) {
    // An existing offer for this SKU is a re-publish, not a failure.
    const existing = await findExistingOffer(sku);
    if (!existing) {
      return { ok: false, error: describe(error, "eBay rejected the offer") };
    }
    offerId = existing;
  }

  try {
    // 3. Make it live.
    const published = await ebayFetch<{ listingId: string }>(
      `/sell/inventory/v1/offer/${offerId}/publish`,
      { method: "POST" },
    );
    const domain =
      config.ebay.environment === "production"
        ? "https://www.ebay.co.uk/itm"
        : "https://sandbox.ebay.co.uk/itm";
    return {
      ok: true,
      externalId: published.listingId,
      externalUrl: `${domain}/${published.listingId}`,
    };
  } catch (error) {
    return { ok: false, error: describe(error, "eBay wouldn't publish the offer") };
  }
}

async function findExistingOffer(sku: string): Promise<string | null> {
  try {
    const result = await ebayFetch<{ offers?: Array<{ offerId: string }> }>(
      `/sell/inventory/v1/offer?sku=${encodeURIComponent(sku)}`,
      { method: "GET" },
    );
    return result.offers?.[0]?.offerId ?? null;
  } catch {
    return null;
  }
}

function describe(error: unknown, prefix: string): string {
  const detail =
    error instanceof EbayApiError
      ? error.message
      : error instanceof Error
        ? error.message
        : "Unknown error.";
  return `${prefix}: ${detail}`;
}

/** eBay's inventory API takes condition as an enum name, not the numeric ID. */
const EBAY_CONDITION_ENUM: Record<Listing["condition"], string> = {
  new_with_tags: "NEW_WITH_TAGS",
  excellent: "USED_EXCELLENT",
  good: "USED_VERY_GOOD",
  fair: "USED_ACCEPTABLE",
};

/** Item specifics. eBay wants every value as an array of strings. */
function buildAspects(listing: Listing): Record<string, string[]> {
  const aspects: Record<string, string[]> = {
    Brand: [isKnown(listing.brand) ? listing.brand.value : "Unbranded"],
    Size: [listing.size.as_labelled],
    Colour: [listing.color_primary],
    Type: [listing.garment_type],
  };
  if (isKnown(listing.material)) aspects.Material = [listing.material.value];
  if (listing.style_tags.length > 0) aspects.Style = [listing.style_tags[0]!];
  return aspects;
}

function matchLoosely(key: string): { id: string; path: string } | undefined {
  for (const [name, value] of Object.entries(CATEGORY_IDS)) {
    if (key.includes(name) || name.includes(key)) return value;
  }
  return undefined;
}

/** localhost, 127.x and private LAN ranges are invisible to eBay's fetchers. */
function isPubliclyReachable(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname;
    if (host === "localhost" || host.endsWith(".local")) return false;
    if (/^127\./.test(host) || host === "::1") return false;
    if (/^10\./.test(host) || /^192\.168\./.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}
