import { readJpeg } from "./jpeg";
import { readJpegOrientation, turnForOrientation } from "./photoOrientation";
import { photoSizeToSend } from "./photoSizeToSend";

import type { PhotoTurn, TurnMatrix } from "./photoOrientation";

export type PhotoDrawPlan =
  | { kind: "keep" }
  | {
      kind: "draw";
      /** What the draw does, for a development line: `upright`, `smaller` or `upright and smaller`. */
      change: "upright" | "smaller" | "upright and smaller";
      sourceWidth: number;
      sourceHeight: number;
      /** The size of the picture to send, after the turn and the shrink. */
      width: number;
      height: number;
      /** Moves each source point to its place in the output: the turn first, then the shrink. */
      matrix: TurnMatrix;
    };

/** The picture as it is stored: the same size, and the identity matrix. */
function unturned(width: number, height: number): PhotoTurn {
  return { width, height, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
}

/**
 * What to do with the bytes the camera gave, in one draw. Keep them untouched when they are not a JPEG, or when
 * they need no turn (no Orientation, 1, or a value outside 1 to 8) and no shrink (the long edge is at or under the
 * target). Otherwise the output size and one matrix that does the turn and then the shrink, so the photo is drawn
 * and encoded once. The shrink scales each side to the whole pixel size `photoSizeToSend` gives.
 */
export function planPhotoDraw(bytes: Uint8Array): PhotoDrawPlan {
  const reading = readJpeg(bytes);
  if (!reading.ok) {
    return { kind: "keep" };
  }
  const orientation = readJpegOrientation(bytes);
  const orientationTurn =
    orientation === null || orientation === 1
      ? null
      : turnForOrientation(orientation, reading.width, reading.height);
  const isTurned = orientationTurn !== null;
  const turn = orientationTurn ?? unturned(reading.width, reading.height);
  const size = photoSizeToSend(turn.width, turn.height);
  const isShrunk = size.width !== turn.width || size.height !== turn.height;
  if (!isTurned && !isShrunk) {
    return { kind: "keep" };
  }
  const scaleX = size.width / turn.width;
  const scaleY = size.height / turn.height;
  const [a, b, c, d, e, f] = turn.matrix;

  return {
    kind: "draw",
    change: isTurned ? (isShrunk ? "upright and smaller" : "upright") : "smaller",
    sourceWidth: reading.width,
    sourceHeight: reading.height,
    ...size,
    matrix: [a * scaleX, b * scaleX, c * scaleX, d * scaleY, e * scaleY, f * scaleY, 0, 0, 1],
  };
}
