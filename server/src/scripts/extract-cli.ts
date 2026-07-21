/**
 * Runs the extraction engine against local image files, bypassing HTTP and the
 * database. The fastest loop for judging listing quality while iterating on the
 * prompt.
 *
 *   npm run extract --workspace server -- ./photos/jacket-*.jpg
 */
import path from "node:path";
import { extractListing, type PhotoInput } from "../engine/extract.ts";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: npm run extract --workspace server -- <image...>");
  process.exit(1);
}

const MIME_BY_EXT: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
};

const photos: PhotoInput[] = files.map((file) => {
  const ext = path.extname(file).toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) throw new Error(`Unsupported image type: ${file}`);
  return { absolutePath: path.resolve(file), mimeType };
});

console.error(`Extracting from ${photos.length} photo(s)...`);
const startedAt = Date.now();
const outcome = await extractListing(photos);
const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);

if (!outcome.ok) {
  console.error(`\nFAILED (${outcome.kind}) after ${elapsed}s\n${outcome.reason}`);
  process.exit(1);
}

console.error(`\nOK in ${elapsed}s\n`);
console.log(JSON.stringify(outcome.listing, null, 2));
