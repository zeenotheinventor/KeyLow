import { PHOTO_JPEG_QUALITY, PHOTO_TARGET_LONG_EDGE_PX, stripJpegMetadata } from "@keylow/core";
import sharp from "sharp";

/**
 * A photo whose bytes, after sharp wrote them, are not a JPEG core can walk to its scan and its end. The message is
 * fixed and names no file and holds no bytes, so it can be pasted into a ticket. The eval treats it as it treats
 * any other photo it cannot prepare: it stops the run (first photo) or ends it as partial (later photo).
 */
export class PhotoResizeError extends Error {
  constructor() {
    super("the photo could not be turned into a JPEG that is free of metadata");
    this.name = "PhotoResizeError";
  }
}

/**
 * A photo as the app sends it: turned upright, no longer than `PHOTO_TARGET_LONG_EDGE_PX` on its long edge
 * (a smaller photo is never enlarged), a JPEG at `PHOTO_JPEG_QUALITY`, and with the metadata segments
 * stripped by core's own function, so the eval sends what production would. When that function gives back null
 * it throws `PhotoResizeError`, and never returns bytes that were not stripped, because metadata can hold a
 * location. `strip` is a seam for a test, because sharp never writes a JPEG that core cannot walk.
 */
export async function resizePhoto(
  source: Uint8Array,
  strip: (bytes: Uint8Array) => Uint8Array | null = stripJpegMetadata,
): Promise<Uint8Array> {
  const resized = await sharp(source)
    .rotate()
    .resize({
      width: PHOTO_TARGET_LONG_EDGE_PX,
      height: PHOTO_TARGET_LONG_EDGE_PX,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: Math.round(PHOTO_JPEG_QUALITY * 100) })
    .toBuffer();

  const stripped = strip(resized);
  if (stripped === null) {
    throw new PhotoResizeError();
  }

  return stripped;
}
