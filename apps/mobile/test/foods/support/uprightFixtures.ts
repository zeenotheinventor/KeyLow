import { bytesToBase64 } from "@keylow/core";

// Small JPEGs built from bytes: the structure the readers walk, a frame of the given size, and an Exif
// Orientation when asked. They are two flat bytes of entropy data and not pictures, and no photo is kept.

const text = (word: string) => Array.from(word, (letter) => letter.charCodeAt(0));

const segment = (marker: number, payload: readonly number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];

// Big endian Exif whose one directory entry is the Orientation, a SHORT.
const exifOrientationSegment = (orientation: number): number[] =>
  segment(0xe1, [
    ...text("Exif"),
    0,
    0,
    ...text("MM"),
    0,
    42,
    0,
    0,
    0,
    8,
    0,
    1,
    0x01,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);

type JpegOptions = {
  width: number;
  height: number;
  /** Left out for a JPEG with no Exif at all. */
  orientation?: number;
  /** A JPEG that stops after its frame, so no metadata can be stripped from it. */
  withoutScan?: boolean;
};

export function jpegBytes({ width, height, orientation, withoutScan = false }: JpegOptions) {
  const frame = segment(0xc0, [
    8,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    1,
    1,
    0x11,
    0,
  ]);
  const scan = withoutScan
    ? []
    : [...segment(0xda, [1, 1, 0x00, 0, 63, 0]), 0x12, 0x34, 0xff, 0xd9];

  return Uint8Array.from([
    0xff,
    0xd8,
    ...segment(0xe0, [...text("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...(orientation === undefined ? [] : exifOrientationSegment(orientation)),
    ...frame,
    ...scan,
  ]);
}

export const jpegBase64 = (options: JpegOptions) => bytesToBase64(jpegBytes(options));
