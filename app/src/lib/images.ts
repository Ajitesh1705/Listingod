import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { UploadPhoto } from "./api";

/**
 * Phone cameras produce 3-4k images at several MB each. Uploading those raw over
 * mobile data is the slowest step in the whole flow, and the vision model gains
 * nothing from them — 1280px is comfortably enough to read a care label.
 *
 * Compressing here rather than server-side is deliberate: it's the difference
 * between a 6MB upload and a 300KB one, and time-to-first-listing is the metric.
 */

/** Longest edge, in pixels. Below ~1000 small print on care labels starts to go. */
const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.8;

export interface SourcePhoto {
  uri: string;
  width: number;
  height: number;
}

export async function compressForUpload(
  photo: SourcePhoto,
  index: number,
): Promise<UploadPhoto> {
  const longest = Math.max(photo.width, photo.height);
  const context = ImageManipulator.manipulate(photo.uri);

  // Only ever downscale. Enlarging a small photo adds bytes and no detail.
  if (longest > MAX_EDGE) {
    const scale = MAX_EDGE / longest;
    context.resize({
      width: Math.round(photo.width * scale),
      height: Math.round(photo.height * scale),
    });
  }

  const rendered = await context.renderAsync();
  const result = await rendered.saveAsync({
    compress: JPEG_QUALITY,
    format: SaveFormat.JPEG,
  });

  return {
    uri: result.uri,
    name: `photo-${index + 1}.jpg`,
    type: "image/jpeg",
  };
}

export function compressAll(photos: SourcePhoto[]): Promise<UploadPhoto[]> {
  return Promise.all(photos.map(compressForUpload));
}
