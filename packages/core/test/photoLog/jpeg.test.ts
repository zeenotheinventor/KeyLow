import { describe, expect, it } from "vitest";

import {
  EOI,
  PNG_HEADER,
  SOI,
  buildJpeg,
  commentSegment,
  entropyData,
  exifSegment,
  frameSegment,
  jfifSegment,
  scanSegment,
  segment,
  tableSegment,
} from "./jpegFixtures";
import { readJpeg, stripJpegMetadata } from "../../src/photoLog";

const bytesOf = (...parts: number[][]) => Uint8Array.from(parts.flat());

// The stripped bytes of a file the test knows is whole.
function strippedOf(bytes: Uint8Array): Uint8Array {
  const stripped = stripJpegMetadata(bytes);
  if (stripped === null) {
    throw new Error("The JPEG was not whole");
  }

  return stripped;
}

describe("readJpeg", () => {
  it("should read the size from the start of frame", () => {
    expect(readJpeg(buildJpeg({ frame: frameSegment(1280, 720) }))).toEqual({
      ok: true,
      width: 1280,
      height: 720,
    });
  });

  it("should read a size above 255 in both bytes", () => {
    expect(readJpeg(buildJpeg({ frame: frameSegment(4032, 3024) }))).toEqual({
      ok: true,
      width: 4032,
      height: 3024,
    });
  });

  it.each(
    [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].map(
      (marker) => [marker.toString(16), marker] as const,
    ),
  )("should read the size from the frame marker 0x%s", (_name, marker) => {
    expect(readJpeg(buildJpeg({ frame: frameSegment(640, 480, marker) }))).toMatchObject({
      ok: true,
      width: 640,
      height: 480,
    });
  });

  it("should not take a table (0xC4), a reserved marker (0xC8) or an arithmetic table (0xCC) for a frame", () => {
    const fakeFrames = [0xc4, 0xc8, 0xcc].map((marker) => segment(marker, [8, 9, 9, 9, 9, 1, 1]));

    expect(readJpeg(bytesOf(SOI, ...fakeFrames, frameSegment(320, 240), EOI))).toEqual({
      ok: true,
      width: 320,
      height: 240,
    });
  });

  it("should read the first frame when there are two", () => {
    expect(
      readJpeg(bytesOf(SOI, frameSegment(100, 50), frameSegment(300, 200), EOI)),
    ).toMatchObject({ width: 100, height: 50 });
  });

  it("should skip metadata and fill bytes before the frame", () => {
    expect(
      readJpeg(bytesOf(SOI, [0xff], exifSegment, commentSegment, frameSegment(64, 48), EOI)),
    ).toMatchObject({ width: 64, height: 48 });
  });

  it("should refuse a PNG as not a JPEG", () => {
    expect(readJpeg(PNG_HEADER)).toEqual({ ok: false, reason: "not_jpeg" });
  });

  it("should refuse no bytes as not a JPEG", () => {
    expect(readJpeg(new Uint8Array())).toEqual({ ok: false, reason: "not_jpeg" });
  });

  it("should refuse a lone first byte of the start marker as not a JPEG", () => {
    expect(readJpeg(Uint8Array.from([0xff]))).toEqual({ ok: false, reason: "not_jpeg" });
  });

  it("should call a JPEG cut before the frame truncated", () => {
    const whole = buildJpeg();
    const cutBeforeFrame = whole.slice(0, SOI.length + jfifSegment.length + 10);

    expect(readJpeg(cutBeforeFrame)).toEqual({ ok: false, reason: "truncated" });
  });

  it("should call a JPEG with only its start marker truncated", () => {
    expect(readJpeg(Uint8Array.from(SOI))).toEqual({ ok: false, reason: "truncated" });
  });

  it("should call a JPEG cut inside the frame segment truncated", () => {
    const whole = buildJpeg({ extras: [] });
    const frameStart = SOI.length + jfifSegment.length + tableSegment.length;

    expect(readJpeg(whole.slice(0, frameStart + 6))).toEqual({ ok: false, reason: "truncated" });
  });

  it("should refuse a JPEG with no frame as not a JPEG", () => {
    expect(readJpeg(bytesOf(SOI, jfifSegment, EOI))).toEqual({ ok: false, reason: "not_jpeg" });
  });

  it("should refuse bytes where a marker belongs as not a JPEG", () => {
    expect(readJpeg(bytesOf(SOI, [0x12, 0x34, 0x56, 0x78]))).toEqual({
      ok: false,
      reason: "not_jpeg",
    });
  });

  it("should refuse a frame of no width or no height as not a JPEG", () => {
    expect(readJpeg(buildJpeg({ frame: frameSegment(0, 720) }))).toEqual({
      ok: false,
      reason: "not_jpeg",
    });
    expect(readJpeg(buildJpeg({ frame: frameSegment(1280, 0) }))).toEqual({
      ok: false,
      reason: "not_jpeg",
    });
  });

  it("should refuse a frame too short to hold a size as not a JPEG", () => {
    expect(readJpeg(bytesOf(SOI, segment(0xc0, [8, 0, 1]), EOI))).toEqual({
      ok: false,
      reason: "not_jpeg",
    });
  });
});

describe("stripJpegMetadata", () => {
  const withMetadata = buildJpeg({ extras: [exifSegment, commentSegment] });
  const withoutMetadata = buildJpeg();

  it("should remove the Exif segment and the comment", () => {
    expect(stripJpegMetadata(withMetadata)).toEqual(withoutMetadata);
  });

  it("should leave nothing of the Exif words in the bytes", () => {
    const stripped = strippedOf(withMetadata);
    const asText = String.fromCharCode(...stripped);

    expect(asText).not.toContain("Exif");
    expect(asText).not.toContain("GPS");
    expect(asText).not.toContain("test kitchen");
  });

  it("should read the same size before and after", () => {
    expect(readJpeg(strippedOf(withMetadata))).toEqual(readJpeg(withMetadata));
  });

  it("should give back the same bytes for a JPEG with no metadata", () => {
    const stripped = stripJpegMetadata(withoutMetadata);

    expect(stripped).toEqual(withoutMetadata);
    expect(stripped).not.toBe(withoutMetadata);
  });

  it("should keep the JFIF segment, the tables, the frame and the entropy data", () => {
    const stripped = strippedOf(withMetadata);

    expect([...stripped].slice(SOI.length, SOI.length + jfifSegment.length)).toEqual(jfifSegment);
    expect([...stripped].slice(-(entropyData.length + EOI.length))).toEqual([
      ...entropyData,
      ...EOI,
    ]);
  });

  it.each(
    [0xe1, 0xe2, 0xe8, 0xed, 0xee, 0xef].map((marker) => [marker.toString(16), marker] as const),
  )("should remove the segment 0x%s", (_name, marker) => {
    const withMarker = buildJpeg({ extras: [segment(marker, [1, 2, 3, 4])] });

    expect(stripJpegMetadata(withMarker)).toEqual(withoutMetadata);
  });

  it("should remove metadata that comes after the first scan, as in a progressive JPEG", () => {
    const progressive = bytesOf(
      SOI,
      frameSegment(800, 600, 0xc2),
      scanSegment,
      entropyData,
      exifSegment,
      tableSegment,
      scanSegment,
      entropyData,
      EOI,
    );
    const expected = bytesOf(
      SOI,
      frameSegment(800, 600, 0xc2),
      scanSegment,
      entropyData,
      tableSegment,
      scanSegment,
      entropyData,
      EOI,
    );

    expect(stripJpegMetadata(progressive)).toEqual(expected);
  });

  it("should drop what follows the end of image, where a trailer may hold metadata", () => {
    const withTrailer = bytesOf([...withoutMetadata], exifSegment);

    expect(stripJpegMetadata(withTrailer)).toEqual(withoutMetadata);
  });

  it("should give back null for a JPEG cut short, with no end of image", () => {
    expect(stripJpegMetadata(withMetadata.slice(0, withMetadata.length - 5))).toBeNull();
  });

  it("should give back null for a JPEG with its end of image removed", () => {
    expect(stripJpegMetadata(withMetadata.slice(0, withMetadata.length - EOI.length))).toBeNull();
  });

  it("should give back null for a JPEG with a frame and no scan", () => {
    expect(
      stripJpegMetadata(bytesOf(SOI, jfifSegment, tableSegment, frameSegment(640, 480), EOI)),
    ).toBeNull();
  });

  it("should end the stripped bytes with the end of image and hold a scan", () => {
    const stripped = [...strippedOf(withMetadata)];

    expect(stripped.slice(-EOI.length)).toEqual(EOI);
    expect(stripped.join(",")).toContain(scanSegment.join(","));
  });

  it("should give back null for bytes it cannot read as segments before the end of image", () => {
    const garbled = bytesOf(SOI, jfifSegment, [0x12, 0x34], exifSegment, EOI);

    expect(stripJpegMetadata(garbled)).toBeNull();
  });

  it("should not change the bytes it is given", () => {
    const original = Uint8Array.from(withMetadata);
    stripJpegMetadata(withMetadata);

    expect(withMetadata).toEqual(original);
  });
});
