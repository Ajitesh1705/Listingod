import { z } from "zod";
import { Listing } from "./listing.ts";

/** ---------------------------------------------------------------- items -- */

export const ITEM_STATUSES = [
  "uploaded",
  "extracting",
  "ready",
  "extraction_failed",
] as const;
export const ItemStatus = z.enum(ITEM_STATUSES);
export type ItemStatus = z.infer<typeof ItemStatus>;

/** ---------------------------------------------------------- marketplaces -- */

export const MARKETPLACES = ["ebay", "vinted", "depop"] as const;
export const MarketplaceKey = z.enum(MARKETPLACES);
export type MarketplaceKey = z.infer<typeof MarketplaceKey>;

export const MARKETPLACE_LABELS: Record<MarketplaceKey, string> = {
  ebay: "eBay",
  vinted: "Vinted",
  depop: "Depop",
};

/** --------------------------------------------------------- publish jobs -- */

export const JOB_STATUSES = ["queued", "publishing", "live", "failed"] as const;
export const JobStatus = z.enum(JOB_STATUSES);
export type JobStatus = z.infer<typeof JobStatus>;

/** ---------------------------------------------------------- validation --- */

/**
 * Produced by an adapter's `validate` before publish is allowed. `missing` is
 * what blocks; `warnings` is what the seller should know but can ship without.
 * Field paths are dot-paths into `Listing` so the review screen can jump to them.
 */
export interface ValidationResult {
  marketplace: MarketplaceKey;
  ok: boolean;
  missing: Array<{ field: string; message: string }>;
  warnings: Array<{ field: string; message: string }>;
}

/** What an adapter would actually send, shown on the review screen as a preview. */
export interface MappedListing {
  marketplace: MarketplaceKey;
  categoryId: string;
  categoryPath: string;
  conditionId: string;
  conditionLabel: string;
  title: string;
  description: string;
}

export interface PublishResult {
  ok: boolean;
  externalId?: string;
  externalUrl?: string;
  error?: string;
  /** True when this came from the simulator rather than a real marketplace API. */
  simulated?: boolean;
}

/** ------------------------------------------------------- API view models -- */

export interface PhotoView {
  id: string;
  url: string;
}

export interface JobView {
  id: string;
  marketplace: MarketplaceKey;
  status: JobStatus;
  /** True when publishing was simulated. Surfaced in the UI, never hidden. */
  simulated: boolean;
  externalId: string | null;
  externalUrl: string | null;
  error: string | null;
  updatedAt: string;
}

export interface ItemSummary {
  id: string;
  status: ItemStatus;
  /** Null until extraction lands — the dashboard shows a placeholder meanwhile. */
  title: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  jobs: JobView[];
}

export interface ItemDetail extends ItemSummary {
  listing: Listing | null;
  /** Human-readable reason when status is `extraction_failed`. */
  extractionError: string | null;
  photos: PhotoView[];
}

/** Drives the dashboard's activation metric — the number this demo optimises for. */
export interface ActivationStats {
  signupAt: string;
  firstLiveAt: string | null;
  /** Seconds from signup to first live listing. Null until something goes live. */
  timeToFirstLiveSeconds: number | null;
  liveListingCount: number;
  itemCount: number;
}
