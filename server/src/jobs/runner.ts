import type { PublishJob } from "@prisma/client";
import type { MarketplaceKey } from "@listingflow/shared";
import { config } from "../config.ts";
import { prisma } from "../db.ts";
import { getAdapter } from "../adapters/index.ts";
import { parseListing } from "../lib/serialize.ts";
import { photoUrl } from "../lib/storage.ts";

/**
 * A queue table polled on an interval, in-process. Deliberately the simplest
 * thing that gives real async publish semantics — queued -> publishing -> live |
 * failed — without standing up Redis for a demo.
 *
 * PROD: move to a real queue (BullMQ/SQS) with retries, backoff and a dead-letter
 * queue. The `PublishJob` row already carries `attempts`, so the state machine
 * survives the swap; only this file's polling loop is thrown away.
 */

/** Publishing several marketplaces at once is the normal case, so no serialisation. */
const MAX_CONCURRENT = 3;

let timer: NodeJS.Timeout | null = null;
let running = false;
const inFlight = new Set<string>();

export async function enqueuePublishJobs(
  itemId: string,
  marketplaces: MarketplaceKey[],
): Promise<PublishJob[]> {
  return Promise.all(
    marketplaces.map((marketplace) =>
      prisma.publishJob.upsert({
        where: { itemId_marketplace: { itemId, marketplace } },
        // Re-publishing an item resets the row rather than stacking duplicates.
        update: { status: "queued", error: null, externalId: null, externalUrl: null },
        create: { itemId, marketplace, status: "queued" },
      }),
    ),
  );
}

export function startJobRunner(): void {
  if (timer) return;
  timer = setInterval(() => {
    void tick();
  }, config.jobPollIntervalMs);
  // Don't hold the process open on shutdown just because the poller is ticking.
  timer.unref();
  console.log(`[jobs] publish runner polling every ${config.jobPollIntervalMs}ms`);
}

export function stopJobRunner(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

async function tick(): Promise<void> {
  if (running) return; // Skip rather than overlap — the next tick is 750ms away.
  running = true;
  try {
    const capacity = MAX_CONCURRENT - inFlight.size;
    if (capacity <= 0) return;

    const queued = await prisma.publishJob.findMany({
      where: { status: "queued", id: { notIn: [...inFlight] } },
      orderBy: { createdAt: "asc" },
      take: capacity,
    });

    for (const job of queued) {
      inFlight.add(job.id);
      void processJob(job.id).finally(() => inFlight.delete(job.id));
    }
  } catch (error) {
    console.error("[jobs] tick failed:", error);
  } finally {
    running = false;
  }
}

async function processJob(jobId: string): Promise<void> {
  try {
    const job = await prisma.publishJob.update({
      where: { id: jobId },
      data: { status: "publishing", attempts: { increment: 1 } },
      include: { item: { include: { photos: { orderBy: { position: "asc" } } } } },
    });

    const listing = parseListing(job.item.listingJson);
    if (!listing) {
      await fail(jobId, "The listing was removed before it could be published.");
      return;
    }

    const adapter = getAdapter(job.marketplace as MarketplaceKey);
    const context = {
      itemId: job.itemId,
      photoCount: job.item.photos.length,
      photoUrls: job.item.photos.map((photo) => photoUrl(photo.filename)),
    };

    // Last line of defence: the listing may have been edited between validate
    // and the job actually running.
    const validation = adapter.validate(listing, context);
    if (!validation.ok) {
      await fail(
        jobId,
        validation.missing.map((m) => m.message).join(" "),
      );
      return;
    }

    const result = await adapter.publish(listing, context);
    if (!result.ok) {
      await fail(jobId, result.error ?? "Publishing failed.");
      return;
    }

    await prisma.publishJob.update({
      where: { id: jobId },
      data: {
        status: "live",
        externalId: result.externalId ?? null,
        externalUrl: result.externalUrl ?? null,
        simulated: result.simulated ?? false,
        error: null,
      },
    });
    console.log(`[jobs] ${jobId} live on ${adapter.key} (${result.externalId})`);
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "Unexpected publishing failure.";
    console.error(`[jobs] ${jobId} crashed:`, error);
    await fail(jobId, reason);
  }
}

async function fail(jobId: string, error: string): Promise<void> {
  await prisma.publishJob
    .update({ where: { id: jobId }, data: { status: "failed", error } })
    .catch(() => undefined);
}
