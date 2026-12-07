import {
  PHOTO_JPEG_QUALITY,
  base64ToBytes,
  planPhotoDraw,
  readJpeg,
  stripJpegMetadata,
} from "@keylow/core";
import { FilterMode, ImageFormat, MipmapMode, Skia } from "@shopify/react-native-skia";

import type { PhotoDrawPlan } from "@keylow/core";

/** Skia's JPEG encoder takes a whole number from 0 to 100 where the contract's quality is a fraction of 1. */
const SKIA_JPEG_QUALITY = Math.round(PHOTO_JPEG_QUALITY * 100);

/** Long enough for two frames at 60 frames a second, so the reading board is on the screen before the turn holds the thread. */
const PAINT_WAIT_MS = 32;

type Draw = Extract<PhotoDrawPlan, { kind: "draw" }>;

/** The disposable things a draw makes, so one `finally` lets go of all of them whatever step ended it. */
type Disposable = { dispose: () => void };

/**
 * The photo the server should be sent: pixels that are upright with no Orientation tag and no longer than core's
 * size to send, as base64, or undefined when they could not be made so. Undefined is the only answer to a draw
 * that fails, and the caller shows its failed screen: the camera's own capture is never sent in its place. A photo
 * that needs no draw (no Exif, Orientation 1, a value outside 1 to 8, or bytes that are not a JPEG, and a long edge
 * within the target) comes back as the same string, and Skia is not touched. The turn and the shrink are decided by core, in
 * one matrix, from the Orientation tag and the size in the camera's own bytes. Skia is handed a copy with the Exif
 * removed, so it has no tag to apply by itself, and core's matrix is drawn exactly once. Nothing is written
 * anywhere: the bytes live in memory only.
 */
export async function makePhotoUpright(
  base64: string,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const bytes = base64ToBytes(base64);
  if (bytes === null) {
    return base64;
  }
  const plan = planPhotoDraw(bytes);
  if (plan.kind === "keep") {
    const reading = readJpeg(bytes);
    if (reading.ok) {
      sayWhatWasSent("as taken", reading.width, reading.height);
    }
    return base64;
  }

  // The reading board is already set. Waiting here lets it reach the screen before Skia holds the JavaScript thread.
  await new Promise((resolve) => setTimeout(resolve, PAINT_WAIT_MS));
  // Cancelled during the wait: the caller ignores the answer, so Skia is not worth the thread.
  if (signal?.aborted === true) {
    return undefined;
  }
  const drawn = drawPhotoWithSkia(bytes, plan);
  if (drawn !== undefined) {
    sayWhatWasSent(plan.change, plan.width, plan.height);
  }

  return drawn;
}

/** A development line with the size that went to the server. Never the bytes, and nothing at all in production. */
function sayWhatWasSent(how: "as taken" | Draw["change"], width: number, height: number): void {
  if (__DEV__) {
    console.log(`Photo sent ${how}, ${width} x ${height}`);
  }
}

/**
 * Decodes the camera's JPEG without its Exif, draws it onto a surface once with core's matrix (the turn and the shrink
 * together) and encodes a JPEG. Undefined on any failure, and never a fallback to the camera's capture.
 */
export function drawPhotoWithSkia(bytes: Uint8Array, plan: Draw): string | undefined {
  // Essential, not a precaution: the iOS Skia applies the Exif tag when it decodes, so the Exif is removed first and
  // the turn is drawn once, by core's matrix.
  const withoutExif = stripJpegMetadata(bytes);
  if (withoutExif === null) {
    return undefined;
  }
  const made: Disposable[] = [];
  try {
    const data = Skia.Data.fromBytes(withoutExif);
    made.push(data);
    const image = Skia.Image.MakeImageFromEncoded(data);
    if (image === null) {
      return undefined;
    }
    made.push(image);
    // Catches a decoder that had turned the picture a quarter turn anyway (Orientation 5 to 8, where width and height
    // swap). It cannot see a half turn or a mirror, which keep the size.
    if (image.width() !== plan.sourceWidth || image.height() !== plan.sourceHeight) {
      return undefined;
    }
    const surface = Skia.Surface.Make(plan.width, plan.height);
    if (surface === null) {
      return undefined;
    }
    made.push(surface);
    const canvas = surface.getCanvas();
    canvas.concat([...plan.matrix]);
    // Linear filtering with mipmaps is asked for so that a large shrink averages the pixels it covers. The plain
    // `drawImage` samples the nearest pixel, which skips pixels and keeps full contrast aliasing.
    canvas.drawImageOptions(image, 0, 0, FilterMode.Linear, MipmapMode.Linear);
    const snapshot = surface.makeImageSnapshot();
    made.push(snapshot);
    const encoded = encodeToBase64(snapshot);

    // The pixel size is core's, so it is not judged here. The bytes still can be over the limit, and the api client
    // answers too_large for those, with its own board.
    return encoded;
  } catch {
    // No message and no error object: nothing of the photo may reach a log.
    return undefined;
  } finally {
    for (const thing of made.reverse()) {
      disposeWithoutThrowing(thing);
    }
  }
}

/**
 * A dispose that throws must not replace the answer of the function, or stop the others being disposed. The turned
 * photo is good whatever happened to an object that is no longer referenced, and nothing of the photo is kept by it.
 */
function disposeWithoutThrowing(thing: Disposable): void {
  try {
    thing.dispose();
  } catch {
    // Nothing to tell the person, and nothing to log.
  }
}

/** Skia's encoder answers null when it cannot encode, though its type says a string. */
function encodeToBase64(snapshot: {
  encodeToBase64: (format: ImageFormat, quality: number) => string | null;
}): string | undefined {
  const encoded = snapshot.encodeToBase64(ImageFormat.JPEG, SKIA_JPEG_QUALITY);

  return encoded === null || encoded === "" ? undefined : encoded;
}
