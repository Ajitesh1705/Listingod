import { prisma } from "../db.ts";
import { photoPath } from "../lib/storage.ts";
import { extractListing, type PhotoInput } from "./extract.ts";

/**
 * Extraction runs in-process, so anything mid-flight when the server stops is
 * lost — nothing will ever move it out of `extracting`, and the app would poll a
 * status that can never change. Recovered at boot instead of stranding the item.
 *
 * PROD: with a real queue this becomes a visibility timeout and the job is
 * redelivered rather than failed.
 */
export async function recoverStrandedItems(): Promise<void> {
  const { count } = await prisma.item.updateMany({
    where: { status: "extracting" },
    data: {
      status: "extraction_failed",
      extractionError:
        "The server restarted while this item was being read. Your photos are safe — open it to try again.",
    },
  });
  if (count > 0) {
    console.log(`[extract] recovered ${count} item(s) stranded by a restart`);
  }
}

/**
 * Owns the item's extraction lifecycle: `extracting` -> `ready` |
 * `extraction_failed`. Runs detached from the upload request, and is the only
 * place those statuses are written, so an item can never be left mid-flight.
 */
export async function runExtraction(itemId: string): Promise<void> {
  const startedAt = Date.now();

  try {
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { photos: { orderBy: { position: "asc" } } },
    });
    if (!item) return; // Deleted while we were queued — nothing to do.

    await prisma.item.update({
      where: { id: itemId },
      data: { status: "extracting", extractionError: null },
    });

    const photos: PhotoInput[] = item.photos.map((photo) => ({
      absolutePath: photoPath(photo.filename),
      mimeType: photo.mimeType,
    }));

    const outcome = await extractListing(photos);
    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);

    if (!outcome.ok) {
      console.warn(
        `[extract] ${itemId} failed (${outcome.kind}) in ${elapsed}s: ${outcome.reason}`,
      );
      await prisma.item.update({
        where: { id: itemId },
        data: { status: "extraction_failed", extractionError: outcome.reason },
      });
      return;
    }

    console.log(
      `[extract] ${itemId} ready in ${elapsed}s: ${outcome.listing.title}`,
    );
    await prisma.item.update({
      where: { id: itemId },
      data: {
        status: "ready",
        listingJson: JSON.stringify(outcome.listing),
        extractionError: null,
      },
    });
  } catch (error) {
    // Anything uncaught still has to land the item somewhere terminal, or the
    // app polls `extracting` forever.
    const reason =
      error instanceof Error ? error.message : "Unexpected extraction failure.";
    console.error(`[extract] ${itemId} crashed:`, error);
    await prisma.item
      .update({
        where: { id: itemId },
        data: { status: "extraction_failed", extractionError: reason },
      })
      .catch(() => undefined);
  }
}
