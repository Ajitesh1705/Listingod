import type {
  Listing,
  MappedListing,
  MarketplaceKey,
  PublishResult,
  ValidationResult,
} from "@listingflow/shared";

export interface PublishContext {
  itemId: string;
  photoCount: number;
  /**
   * Publicly reachable image URLs. eBay fetches images from these itself, so
   * anything behind localhost is invisible to it — see the check in `validate`.
   */
  photoUrls?: string[];
}

/**
 * One module per marketplace. Everything platform-specific lives behind this
 * interface so the extraction engine stays marketplace-agnostic and a fourth
 * marketplace is a new file, not a change to existing ones.
 */
export interface MarketplaceAdapter {
  key: MarketplaceKey;

  /** Internal taxonomy -> the platform's category/catalog identifier. */
  mapCategory(listing: Listing): { id: string; path: string };

  /** Our four-value condition -> the platform's condition vocabulary. */
  mapCondition(listing: Listing): { id: string; label: string };

  /** Reshapes copy to the platform's limits and register. */
  formatCopy(listing: Listing): { title: string; description: string };

  /**
   * Runs BEFORE publish and drives the review screen. `missing` blocks publish;
   * `warnings` do not. Both name the exact field so the UI can point at it.
   */
  validate(listing: Listing, context: PublishContext): ValidationResult;

  /** SIMULATED in this demo — see each adapter for what the real call would be. */
  publish(listing: Listing, context: PublishContext): Promise<PublishResult>;
}

export function mapListing(
  adapter: MarketplaceAdapter,
  listing: Listing,
): MappedListing {
  const category = adapter.mapCategory(listing);
  const condition = adapter.mapCondition(listing);
  const copy = adapter.formatCopy(listing);
  return {
    marketplace: adapter.key,
    categoryId: category.id,
    categoryPath: category.path,
    conditionId: condition.id,
    conditionLabel: condition.label,
    title: copy.title,
    description: copy.description,
  };
}

/** ------------------------------------------------------------- helpers -- */

export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  // Trim at a word boundary so titles don't end mid-word.
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd();
}

const UNKNOWN_VALUES = new Set(["", "unknown", "n/a", "na", "none", "unbranded"]);

export function isKnown(field: { value: string }): boolean {
  return !UNKNOWN_VALUES.has(field.value.trim().toLowerCase());
}

/**
 * Returns the text only if it says something. The model writes "Unknown" into
 * fields it couldn't read, and that string must never reach a title — a buyer
 * searching for a size does not search for "Unknown".
 */
export function knownText(value: string | null | undefined): string | null {
  if (!value) return null;
  return UNKNOWN_VALUES.has(value.trim().toLowerCase()) ? null : value.trim();
}

/**
 * Shared simulation for the two platforms with no public write API, plus eBay's
 * sandbox stand-in. Realistic latency and a small failure rate so the publish
 * screen's failure states are exercised rather than theoretical.
 */
export async function simulateNetwork(
  latencyMs: [number, number],
  failureRate: number,
): Promise<{ failed: boolean }> {
  const [min, max] = latencyMs;
  const delay = min + Math.random() * (max - min);
  await new Promise((resolve) => setTimeout(resolve, delay));
  return { failed: Math.random() < failureRate };
}
