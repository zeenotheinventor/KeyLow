// Small JPEGs built from bytes. They have the structure the readers walk (markers, lengths, entropy data)
// and are not meant to decode as pictures. No photo file is committed.

const text = (word: string) => Array.from(word, (letter) => letter.charCodeAt(0));

/** A segment: the marker, a two byte length that counts itself, then the payload. */
export const segment = (marker: number, payload: readonly number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

export const SOI = [0xff, 0xd8];
export const EOI = [0xff, 0xd9];

export const jfifSegment = segment(0xe0, [...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const exifSegment = segment(0xe1, [...text("Exif"), 0, 0, ...text("GPS"), 1, 2, 3]);
export const commentSegment = segment(0xfe, text("taken at a test kitchen"));
export const tableSegment = segment(0xdb, [0, ...Array.from({ length: 64 }, () => 16)]);

/** A baseline start of frame: 8 bit samples, the size, and one component. */
export const frameSegment = (width: number, height: number, marker = 0xc0): number[] =>
  segment(marker, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);

// Entropy data with a stuffed 0xFF 0x00 and a restart marker in it, which are not segment markers.
export const entropyData = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0x78];

export const scanSegment = segment(0xda, [1, 1, 0x00, 0, 63, 0]);

type Parts = { frame?: number[]; extras?: number[][] };

/** SOI, JFIF, any extra segments, the tables, the frame, the scan, its entropy data and EOI. */
export function buildJpeg({
  frame = frameSegment(1280, 720),
  extras = [],
}: Parts = {}): Uint8Array {
  return Uint8Array.from([
    ...SOI,
    ...jfifSegment,
    ...extras.flat(),
    ...tableSegment,
    ...frame,
    ...scanSegment,
    ...entropyData,
    ...EOI,
  ]);
}

export const PNG_HEADER = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
