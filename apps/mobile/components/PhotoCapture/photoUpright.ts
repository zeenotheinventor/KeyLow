import {
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_BASE64_CHARACTERS,
  base64ToBytes,
  planPhotoTurn,
  readJpeg,
  stripJpegMetadata,
} from "@keylow/core";
import { ImageFormat, Skia } from "@shopify/react-native-skia";

import type { PhotoTurnPlan } from "@keylow/core";

/** Skia's JPEG encoder takes a whole number from 0 to 100 where the contract's quality is a fraction of 1. */
const SKIA_JPEG_QUALITY = Math.round(PHOTO_JPEG_QUALITY * 100);

/** Long enough for two frames at 60 frames a second, so the reading board is on the screen before the turn holds the thread. */
const PAINT_WAIT_MS = 32;

type Turn = Extract<PhotoTurnPlan, { kind: "turn" }>;

/** The disposable things a turn makes, so one `finally` lets go of all of them whatever step ended it. */
type Disposable = { dispose: () => void };

/**
 * The photo the server should be sent: pixels that are upright with no Orientation tag, as base64, or undefined when
 * they could not be made so. A photo that needs no turn (no Exif, Orientation 1, a value outside 1 to 8, or bytes that
 * are not a JPEG) comes back as the same string, and Skia is not touched. The turn is decided by core from the
 * Orientation tag in the camera's own bytes. Skia is handed a copy with the Exif removed, so it has no tag to apply
 * by itself, and core's turn is drawn exactly once. Nothing is written anywhere: the bytes live in memory only.
 */
export async function makePhotoUpright(base64: string): Promise<string | undefined> {
  const bytes = base64ToBytes(base64);
  const plan = bytes === null ? null : planPhotoTurn(bytes);
  if (bytes === null || plan === null || plan.kind === "keep") {
    const reading = bytes === null ? null : readJpeg(bytes);
    if (reading?.ok === true) {
      sayWhatWasSent("as taken", reading.width, reading.height);
    }
    return base64;
  }

  // The reading board is already set. Waiting here lets it reach the screen before Skia holds the JavaScript thread.
  await new Promise((resolve) => setTimeout(resolve, PAINT_WAIT_MS));
  const upright = turnPhotoWithSkia(bytes, plan);
  if (upright !== undefined) {
    sayWhatWasSent("upright", plan.width, plan.height);
  }

  return upright;
}

/** A development line with the size that went to the server. Never the bytes, and nothing at all in production. */
function sayWhatWasSent(how: "as taken" | "upright", width: number, height: number): void {
  if (__DEV__) {
    console.log(`Photo sent ${how}, ${width} x ${height}`);
  }
}

/** Decodes the camera's JPEG without its Exif, draws core's turn onto a surface once and encodes a JPEG. Undefined on any failure. */
export function turnPhotoWithSkia(bytes: Uint8Array, plan: Turn): string | undefined {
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
    // A decoder that had already turned the picture would be turned a second time. It cannot with no tag, and this is the proof.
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
    canvas.drawImage(image, 0, 0);
    const snapshot = surface.makeImageSnapshot();
    made.push(snapshot);
    const encoded = encodeToBase64(snapshot);

    return encoded === undefined || encoded.length > PHOTO_MAX_BASE64_CHARACTERS
      ? undefined
      : encoded;
  } catch {
    // No message and no error object: nothing of the photo may reach a log.
    return undefined;
  } finally {
    for (const thing of made.reverse()) {
      thing.dispose();
    }
  }
}

/** Skia's encoder answers null when it cannot encode, though its type says a string. */
function encodeToBase64(snapshot: {
  encodeToBase64: (format: ImageFormat, quality: number) => string | null;
}): string | undefined {
  const encoded = snapshot.encodeToBase64(ImageFormat.JPEG, SKIA_JPEG_QUALITY);

  return encoded === null || encoded === "" ? undefined : encoded;
}
