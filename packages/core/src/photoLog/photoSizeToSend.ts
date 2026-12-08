import { PHOTO_TARGET_LONG_EDGE_PX } from "./limits";

export type PhotoSize = { width: number; height: number };

/**
 * The size a photo should be sent at. A photo whose long edge is at or under `PHOTO_TARGET_LONG_EDGE_PX` keeps its size.
 * A bigger one is scaled so its long edge is exactly the target and its shape is kept. The other side is the exact
 * proportion rounded to the nearest whole pixel (a half rounds up) and is never less than 1.
 */
export function photoSizeToSend(width: number, height: number): PhotoSize {
  const longEdge = Math.max(width, height);
  if (longEdge <= PHOTO_TARGET_LONG_EDGE_PX) {
    return { width, height };
  }
  const scaled = (side: number) =>
    side === longEdge
      ? PHOTO_TARGET_LONG_EDGE_PX
      : Math.max(1, Math.round((side * PHOTO_TARGET_LONG_EDGE_PX) / longEdge));

  return { width: scaled(width), height: scaled(height) };
}
