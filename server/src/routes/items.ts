import { Router } from "express";
import { z } from "zod";
import {
  Listing,
  MarketplaceKey,
  normalizeListing,
  validateListing,
  type MappedListing,
  type ValidationResult,
} from "@listingflow/shared";
import { prisma } from "../db.ts";
import { requireUser } from "../middleware/auth.ts";
import { photoUpload, removePhotoFiles } from "../lib/storage.ts";
import { toItemDetail, toItemSummary, toJobView, parseListing } from "../lib/serialize.ts";
import { getAdapter, mapListing } from "../adapters/index.ts";
import { runExtraction } from "../engine/pipeline.ts";
import { enqueuePublishJobs } from "../jobs/runner.ts";

export const itemsRouter = Router();
itemsRouter.use(requireUser);

const withRelations = { photos: true, jobs: true } as const;

/** Scopes every lookup to the caller so one seller can't read another's items. */
async function loadItem(itemId: string, userId: string) {
  return prisma.item.findFirst({
    where: { id: itemId, userId },
    include: withRelations,
  });
}

/** ------------------------------------------------------------ create --- */

itemsRouter.post("/", photoUpload.array("photos"), async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: "Attach at least one photo." });
    return;
  }

  const item = await prisma.item.create({
    data: {
      userId: req.userId!,
      status: "extracting",
      photos: {
        create: files.map((file, position) => ({
          filename: file.filename,
          mimeType: file.mimetype,
          position,
        })),
      },
    },
    include: withRelations,
  });

  // Fire and forget: the app polls GET /items/:id and the pipeline writes its own
  // terminal state, so an unhandled rejection here can't strand the item.
  void runExtraction(item.id);

  res.status(201).json({ itemId: item.id, item: toItemDetail(item) });
});

/** -------------------------------------------------------------- read --- */

itemsRouter.get("/", async (req, res) => {
  const items = await prisma.item.findMany({
    where: { userId: req.userId! },
    include: withRelations,
    orderBy: { createdAt: "desc" },
  });
  res.json({ items: items.map(toItemSummary) });
});

itemsRouter.get("/:id", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }
  res.json({ item: toItemDetail(item) });
});

/** ------------------------------------------------------------- edits --- */

itemsRouter.patch("/:id/listing", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }

  const parsed = Listing.safeParse(req.body?.listing);
  if (!parsed.success) {
    res.status(400).json({
      error: "Those edits don't form a complete listing.",
      details: parsed.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      })),
    });
    return;
  }

  const listing = normalizeListing(parsed.data);

  // Same function the review screen runs, so the app can never save something
  // the server would reject — or quietly accept something the app blocked.
  const issues = validateListing(listing);
  if (issues.length > 0) {
    res.status(400).json({
      error: "Some fields need fixing before this can be saved.",
      details: issues,
    });
    return;
  }

  const updated = await prisma.item.update({
    where: { id: item.id },
    data: {
      listingJson: JSON.stringify(listing),
      // A seller editing a failed extraction by hand rescues the item.
      status: "ready",
      extractionError: null,
    },
    include: withRelations,
  });

  res.json({ item: toItemDetail(updated) });
});

/** -------------------------------------------------------- validation --- */

const MarketplaceSelection = z.object({
  marketplaces: z.array(MarketplaceKey).min(1),
});

/**
 * Runs each selected adapter's `validate` and returns the platform-shaped copy
 * alongside it, so the review screen can show both what's blocking and what the
 * listing will actually look like once it lands.
 */
itemsRouter.post("/:id/validate", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }

  const selection = MarketplaceSelection.safeParse(req.body);
  if (!selection.success) {
    res.status(400).json({ error: "Choose at least one marketplace." });
    return;
  }

  const listing = parseListing(item.listingJson);
  if (!listing) {
    res.status(409).json({
      error: "This item has no listing yet. Wait for it to finish, or edit it by hand.",
    });
    return;
  }

  const context = { itemId: item.id, photoCount: item.photos.length };
  const results: ValidationResult[] = [];
  const mapped: MappedListing[] = [];

  for (const key of selection.data.marketplaces) {
    const adapter = getAdapter(key);
    results.push(adapter.validate(listing, context));
    mapped.push(mapListing(adapter, listing));
  }

  res.json({ results, mapped });
});

/** ----------------------------------------------------------- publish --- */

itemsRouter.post("/:id/publish", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }

  const selection = MarketplaceSelection.safeParse(req.body);
  if (!selection.success) {
    res.status(400).json({ error: "Choose at least one marketplace." });
    return;
  }

  const listing = parseListing(item.listingJson);
  if (!listing) {
    res.status(409).json({ error: "This item has no listing to publish yet." });
    return;
  }

  // Validation is re-run server-side. The app disables the button on failure,
  // but the button is not the authority on what's allowed to go live.
  const context = { itemId: item.id, photoCount: item.photos.length };
  const blocked = selection.data.marketplaces
    .map((key) => getAdapter(key).validate(listing, context))
    .filter((result) => !result.ok);

  if (blocked.length > 0) {
    res.status(422).json({
      error: "Some marketplaces are missing required fields.",
      results: blocked,
    });
    return;
  }

  const jobs = await enqueuePublishJobs(item.id, selection.data.marketplaces);
  res.status(202).json({ jobs: jobs.map(toJobView) });
});

itemsRouter.get("/:id/jobs", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }
  res.json({ jobs: item.jobs.map(toJobView) });
});

/** ------------------------------------------------------------ delete --- */

itemsRouter.delete("/:id", async (req, res) => {
  const item = await loadItem(req.params.id, req.userId!);
  if (!item) {
    res.status(404).json({ error: "That item no longer exists." });
    return;
  }
  await prisma.item.delete({ where: { id: item.id } });
  await removePhotoFiles(item.photos.map((photo) => photo.filename));
  res.status(204).end();
});
