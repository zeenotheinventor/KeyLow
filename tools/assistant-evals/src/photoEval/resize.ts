import { PHOTO_JPEG_QUALITY, PHOTO_TARGET_LONG_EDGE_PX, stripJpegMetadata } from "@keylow/core";
import sharp from "sharp";

/**
 * A photo as the app sends it: turned upright, no longer than `PHOTO_TARGET_LONG_EDGE_PX` on its long edge
 * (a smaller photo is never enlarged), a JPEG at `PHOTO_JPEG_QUALITY`, and with the metadata segments
 * stripped by core's own function, so the eval sends what production would.
 */
export async function resizePhoto(source: Uint8Array): Promise<Uint8Array> {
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

  return stripJpegMetadata(resized);
}
