// Tiny JPEGs built from bytes for the photo tests, with the structure the core reader walks (markers, lengths,
// entropy data). They are not pictures, and no photo file is committed. Nothing in production imports this.
import { bytesToBase64, readJpeg } from "../core.ts";

const text = (word: string) => Array.from(word, (letter) => letter.charCodeAt(0));

const segment = (marker: number, payload: readonly number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

const frameOf = (width: number, height: number): number[] =>
  segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);

export const exifBytes = text("Exif-secret-gps");

type JpegOptions = {
  width?: number;
  height?: number;
  /** Adds an APP1 segment, which stripping removes. */
  withExif?: boolean;
  /** Extra entropy bytes, to make the file large. */
  entropy?: readonly number[];
  /** False leaves out the start of scan and its data, which a reader that finds only the frame accepts. */
  withScan?: boolean;
  /** False leaves out the end of image. */
  withEnd?: boolean;
};

/** SOI, JFIF, optional Exif, a table, the frame, a scan, its entropy data and EOI. */
export function jpegOf({
  width = 640,
  height = 480,
  withExif = false,
  entropy = [0x12, 0x34, 0x56],
  withScan = true,
  withEnd = true,
}: JpegOptions = {}): Uint8Array {
  return Uint8Array.from([
    0xff,
    0xd8,
    ...segment(0xe0, [...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...(withExif ? segment(0xe1, [...text("Exif"), 0, 0, ...exifBytes]) : []),
    ...segment(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]),
    ...frameOf(width, height),
    ...(withScan ? [...segment(0xda, [1, 1, 0x00, 0, 63, 0]), ...entropy] : []),
    ...(withEnd ? [0xff, 0xd9] : []),
  ]);
}

export const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

// Sixteen letters and digits, from the characters whose bytes cannot spell a JPEG marker.
const MARKER_CHARACTERS = "abcde01234567";

/** A fresh marker of sixteen characters for one test, so parallel suites never share one. */
export const newMarker = (): string =>
  Array.from(
    { length: 16 },
    () => MARKER_CHARACTERS[Math.floor(Math.random() * MARKER_CHARACTERS.length)],
  ).join("");

/** A JPEG whose base64 holds `marker` (a multiple of four characters long) as a substring. */
export function jpegHoldingMarker(marker: string): Uint8Array {
  // Three bytes make four base64 characters at any position that is a multiple of three, and the entropy of
  // `jpegOf` starts after a fixed prefix, so the marker's bytes are padded until they line up.
  for (let padding = 0; padding < 3; padding += 1) {
    const candidate = jpegOf({
      entropy: [...Array.from({ length: padding }, () => 0x11), ...base64Bytes(marker), 0x34],
    });
    if (bytesToBase64(candidate).includes(marker) && readJpeg(candidate).ok) {
      return candidate;
    }
  }
  throw new Error("The marker did not line up");
}

function base64Bytes(marker: string): number[] {
  const decoded = atob(marker);
  return Array.from(decoded, (letter) => letter.charCodeAt(0));
}

export const base64Of = (bytes: Uint8Array): string => bytesToBase64(bytes);
