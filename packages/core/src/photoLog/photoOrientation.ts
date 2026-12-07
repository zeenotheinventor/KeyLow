/*
 * Which way up a JPEG's pixels are, from the Exif Orientation tag in its bytes, and the turn that makes them
 * upright. It reads the tag and does the sums only. Drawing the turn is the app's job, so every branch about
 * what a value means is here, with no Node, Deno or DOM API.
 */

import { readJpeg } from "./jpeg";

const MARKER_PREFIX = 0xff;
const START_OF_IMAGE = 0xd8;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;
const EXIF_MARKER = 0xe1;
const EXIF_HEADER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
const ORIENTATION_TAG = 0x0112;
const SHORT_TYPE = 3;
const TIFF_MAGIC_NUMBER = 42;
const DIRECTORY_ENTRY_BYTES = 12;

/** A 3 by 3 matrix in row order, as a canvas takes it. A point (x, y) goes to (a x + b y + c, d x + e y + f). */
export type TurnMatrix = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/** The picture's size after the turn, and the matrix that moves each source point to its place in it. */
export type PhotoTurn = { width: number; height: number; matrix: TurnMatrix };

export type PhotoTurnPlan =
  { kind: "keep" } | ({ kind: "turn"; sourceWidth: number; sourceHeight: number } & PhotoTurn);

/** The Exif segment's TIFF part, after its "Exif" header. The walk stops at the scan, because Exif comes before it. */
function findExifPayload(bytes: Uint8Array): Uint8Array | null {
  if (bytes[0] !== MARKER_PREFIX || bytes[1] !== START_OF_IMAGE) {
    return null;
  }
  let position = 2;
  while (position + 3 < bytes.length) {
    if (bytes[position] !== MARKER_PREFIX) {
      return null;
    }
    const marker = bytes[position + 1] ?? 0;
    if (marker === MARKER_PREFIX) {
      // A fill byte before a marker.
      position += 1;
    } else if (marker === START_OF_SCAN || marker === END_OF_IMAGE) {
      return null;
    } else {
      const length = ((bytes[position + 2] ?? 0) << 8) | (bytes[position + 3] ?? 0);
      const end = position + 2 + length;
      if (length < 2 || end > bytes.length) {
        return null;
      }
      const payload = bytes.subarray(position + 4, end);
      if (marker === EXIF_MARKER && EXIF_HEADER.every((byte, index) => payload[index] === byte)) {
        return payload.subarray(EXIF_HEADER.length);
      }
      position = end;
    }
  }

  return null;
}

/**
 * The Exif Orientation tag of the JPEG, as the number it holds, or null when the bytes are not a JPEG, carry no
 * Exif, hold no orientation in the first directory, or are cut short. The number is not checked to be 1 to 8.
 */
export function readJpegOrientation(bytes: Uint8Array): number | null {
  const tiff = findExifPayload(bytes);
  if (tiff === null) {
    return null;
  }
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const isLittleEndian = tiff[0] === 0x49 && tiff[1] === 0x49;
  const isBigEndian = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (
    (!isLittleEndian && !isBigEndian) ||
    tiff.length < 8 ||
    view.getUint16(2, isLittleEndian) !== TIFF_MAGIC_NUMBER
  ) {
    return null;
  }
  const directory = view.getUint32(4, isLittleEndian);
  if (directory + 2 > tiff.length) {
    return null;
  }
  const entryCount = view.getUint16(directory, isLittleEndian);
  for (let index = 0; index < entryCount; index += 1) {
    const entry = directory + 2 + index * DIRECTORY_ENTRY_BYTES;
    if (entry + DIRECTORY_ENTRY_BYTES > tiff.length) {
      return null;
    }
    if (view.getUint16(entry, isLittleEndian) === ORIENTATION_TAG) {
      const isOneShort =
        view.getUint16(entry + 2, isLittleEndian) === SHORT_TYPE &&
        view.getUint32(entry + 4, isLittleEndian) === 1;

      return isOneShort ? view.getUint16(entry + 8, isLittleEndian) : null;
    }
  }

  return null;
}

/**
 * The turn the Exif specification gives each Orientation value, for a picture of this stored size: 1 is upright, 2 and
 * 4 mirror, 3 turns half way, 6 and 8 turn a quarter clockwise and anticlockwise, and 5 and 7 mirror along a diagonal.
 * Null for anything but a whole number from 1 to 8.
 */
export function turnForOrientation(
  orientation: number,
  width: number,
  height: number,
): PhotoTurn | null {
  switch (orientation) {
    case 1:
      return { width, height, matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    case 2:
      return { width, height, matrix: [-1, 0, width, 0, 1, 0, 0, 0, 1] };
    case 3:
      return { width, height, matrix: [-1, 0, width, 0, -1, height, 0, 0, 1] };
    case 4:
      return { width, height, matrix: [1, 0, 0, 0, -1, height, 0, 0, 1] };
    case 5:
      return { width: height, height: width, matrix: [0, 1, 0, 1, 0, 0, 0, 0, 1] };
    case 6:
      return { width: height, height: width, matrix: [0, -1, height, 1, 0, 0, 0, 0, 1] };
    case 7:
      return { width: height, height: width, matrix: [0, -1, height, -1, 0, width, 0, 0, 1] };
    case 8:
      return { width: height, height: width, matrix: [0, 1, 0, -1, 0, width, 0, 0, 1] };
    default:
      return null;
  }
}

/**
 * What to do with the bytes the camera gave. Keep them untouched when they are not a JPEG, carry no Orientation,
 * carry 1, or carry a value that is not 1 to 8. Otherwise the turn, and the size it starts from and ends at.
 */
export function planPhotoTurn(bytes: Uint8Array): PhotoTurnPlan {
  const orientation = readJpegOrientation(bytes);
  const reading = readJpeg(bytes);
  if (orientation === null || orientation === 1 || !reading.ok) {
    return { kind: "keep" };
  }
  const turn = turnForOrientation(orientation, reading.width, reading.height);

  return turn === null
    ? { kind: "keep" }
    : { kind: "turn", sourceWidth: reading.width, sourceHeight: reading.height, ...turn };
}
