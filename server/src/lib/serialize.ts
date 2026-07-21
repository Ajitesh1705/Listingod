import type { Item, Photo, PublishJob } from "@prisma/client";
import {
  Listing,
  type ItemDetail,
  type ItemStatus,
  type ItemSummary,
  type JobStatus,
  type JobView,
  type MarketplaceKey,
} from "@listingflow/shared";
import { photoUrl } from "./storage.ts";

/**
 * The listing round-trips through a JSON string column, so it is re-validated on
 * the way out. A schema change that orphans stored rows surfaces here as a null
 * listing rather than as a malformed object reaching the app.
 */
export function parseListing(json: string | null): Listing | null {
  if (!json) return null;
  try {
    const result = Listing.safeParse(JSON.parse(json));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function toJobView(job: PublishJob): JobView {
  return {
    id: job.id,
    marketplace: job.marketplace as MarketplaceKey,
    status: job.status as JobStatus,
    simulated: job.simulated,
    externalId: job.externalId,
    externalUrl: job.externalUrl,
    error: job.error,
    updatedAt: job.updatedAt.toISOString(),
  };
}

type ItemWithRelations = Item & { photos: Photo[]; jobs: PublishJob[] };

export function toItemSummary(item: ItemWithRelations): ItemSummary {
  const listing = parseListing(item.listingJson);
  const first = [...item.photos].sort((a, b) => a.position - b.position)[0];
  return {
    id: item.id,
    status: item.status as ItemStatus,
    title: listing?.title ?? null,
    thumbnailUrl: first ? photoUrl(first.filename) : null,
    createdAt: item.createdAt.toISOString(),
    jobs: item.jobs.map(toJobView),
  };
}

export function toItemDetail(item: ItemWithRelations): ItemDetail {
  return {
    ...toItemSummary(item),
    listing: parseListing(item.listingJson),
    extractionError: item.extractionError,
    photos: [...item.photos]
      .sort((a, b) => a.position - b.position)
      .map((photo) => ({ id: photo.id, url: photoUrl(photo.filename) })),
  };
}
