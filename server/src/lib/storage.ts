import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { config } from "../config.ts";

/**
 * PROD: swap for S3 — upload straight from the phone to a pre-signed PUT URL so
 * image bytes never transit this server, and serve reads through CloudFront.
 * `photoUrl` and `photoPath` are the only two places that would change.
 */

fs.mkdirSync(config.uploadDir, { recursive: true });

const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/heic"]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || ".jpg";
    cb(null, `${crypto.randomUUID()}${ext.toLowerCase()}`);
  },
});

export const photoUpload = multer({
  storage,
  limits: {
    fileSize: config.maxPhotoBytes,
    files: config.maxPhotosPerItem,
  },
  fileFilter: (_req, file, cb) => {
    if (!ACCEPTED.has(file.mimetype)) {
      cb(new Error(`Unsupported image type: ${file.mimetype}`));
      return;
    }
    cb(null, true);
  },
});

export function photoPath(filename: string): string {
  return path.join(config.uploadDir, filename);
}

export function photoUrl(filename: string): string {
  return `${config.publicBaseUrl}/uploads/${filename}`;
}

/** Best-effort cleanup — a stranded file is not worth failing a request over. */
export async function removePhotoFiles(filenames: string[]): Promise<void> {
  await Promise.all(
    filenames.map((name) =>
      fs.promises.unlink(photoPath(name)).catch(() => undefined),
    ),
  );
}
