// JPEGs with an Exif Orientation, built from bytes with the segments of `jpegFixtures`. Not pictures.

import {
  EOI,
  SOI,
  frameSegment,
  jfifSegment,
  scanSegment,
  segment,
  tableSegment,
} from "./jpegFixtures";

const text = (word: string) => Array.from(word, (letter) => letter.charCodeAt(0));

type ByteOrder = "big" | "little";

const twoBytes = (value: number, order: ByteOrder) =>
  order === "big" ? [value >> 8, value & 0xff] : [value & 0xff, value >> 8];

const fourBytes = (value: number, order: ByteOrder) => {
  const high = twoBytes(value >> 16, order);
  const low = twoBytes(value & 0xffff, order);
  return order === "big" ? [...high, ...low] : [...low, ...high];
};

type ExifOptions = {
  order?: ByteOrder;
  /** The tags before the orientation in the same directory, each as its tag number. */
  otherTags?: number[];
  /** The type of the orientation entry. A SHORT is 3. */
  orientationType?: number;
};

/** An Exif segment whose first directory holds the orientation, after any `otherTags`. The directory is its own end. */
export function exifOrientationSegment(
  orientation: number,
  { order = "big", otherTags = [], orientationType = 3 }: ExifOptions = {},
): number[] {
  const entry = (tag: number, type: number, value: number) => [
    ...twoBytes(tag, order),
    ...twoBytes(type, order),
    ...fourBytes(1, order),
    ...twoBytes(value, order),
    0,
    0,
  ];
  const entries = [
    ...otherTags.map((tag) => entry(tag, 3, 7)),
    entry(0x0112, orientationType, orientation),
  ];
  const tiff = [
    ...text(order === "big" ? "MM" : "II"),
    ...twoBytes(42, order),
    ...fourBytes(8, order),
    ...twoBytes(entries.length, order),
    ...entries.flat(),
    ...fourBytes(0, order),
  ];

  return segment(0xe1, [...text("Exif"), 0, 0, ...tiff]);
}

/** SOI, JFIF, any extra segments, the tables, a frame of the size, one scan and EOI. */
export function buildJpegWith(width: number, height: number, extras: number[][] = []): Uint8Array {
  return Uint8Array.from([
    ...SOI,
    ...jfifSegment,
    ...extras.flat(),
    ...tableSegment,
    ...frameSegment(width, height),
    ...scanSegment,
    0x12,
    0x34,
    ...EOI,
  ]);
}
