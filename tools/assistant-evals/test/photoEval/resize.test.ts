import {
  PHOTO_MAX_BYTES,
  PHOTO_TARGET_LONG_EDGE_PX,
  readJpeg,
  stripJpegMetadata,
} from "@keylow/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { solidJpeg } from "./support.ts";
import { PhotoResizeError, resizePhoto } from "../../src/photoEval/resize.ts";

const sizeOf = (bytes: Uint8Array) => {
  const reading = readJpeg(bytes);
  if (!reading.ok) {
    throw new Error("The test photo is not a JPEG");
  }
  return { width: reading.width, height: reading.height };
};

describe("resizePhoto", () => {
  it("should bring a 4000 x 3000 photo to a long edge of 1,280", async () => {
    const resized = await resizePhoto(await solidJpeg(4000, 3000));

    expect(sizeOf(resized)).toStrictEqual({ width: 1280, height: 960 });
  });

  it("should bring a tall photo to a long edge of 1,280", async () => {
    const resized = await resizePhoto(await solidJpeg(3000, 4000));

    expect(sizeOf(resized)).toStrictEqual({ width: 960, height: 1280 });
  });

  it("should keep a 640 x 480 photo at its size", async () => {
    const resized = await resizePhoto(await solidJpeg(640, 480));

    expect(sizeOf(resized)).toStrictEqual({ width: 640, height: 480 });
  });

  it("should leave no APP1 segment, where the location and the camera are kept", async () => {
    const withExif = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "#808080" },
    })
      .withExif({ IFD0: { Copyright: "Test owner" } })
      .jpeg()
      .toBuffer();
    const stripped = stripJpegMetadata(withExif);
    expect(stripped).not.toBeNull();
    expect(stripped?.length).toBeLessThan(withExif.length);

    const resized = await resizePhoto(withExif);

    expect(stripJpegMetadata(resized)).toStrictEqual(resized);
    expect(Buffer.from(resized).includes("Exif")).toBe(false);
  });

  it("should refuse a photo whose stripped bytes core cannot walk, and send nothing", async () => {
    const source = await solidJpeg(640, 480);

    const failure = await resizePhoto(source, () => null).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect(failure).toBeInstanceOf(PhotoResizeError);
    expect(failure).toHaveProperty("name", "PhotoResizeError");
    expect(failure).toHaveProperty(
      "message",
      "the photo could not be turned into a JPEG that is free of metadata",
    );
  });

  it("should encode at quality 70, which is smaller than the same picture at 80", async () => {
    const noise = Buffer.alloc(300 * 300 * 3);
    noise.forEach((_, index) => {
      noise[index] = (index * 7919) % 251;
    });
    const raw = { raw: { width: 300, height: 300, channels: 3 as const } };
    const source = await sharp(noise, raw).jpeg({ quality: 95 }).toBuffer();
    const atEighty = await sharp(source).jpeg({ quality: 80 }).toBuffer();

    const resized = await resizePhoto(source);

    expect(resized.length).toBeLessThan(atEighty.length);
  });

  it("should turn a photo that carries EXIF orientation 6 upright and leave no orientation", async () => {
    // 40 wide and 20 high as stored, with orientation 6: a phone held upright, which shows 20 wide and 40 high.
    const sideways = await sharp({
      create: { width: 40, height: 20, channels: 3, background: "#808080" },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect((await sharp(sideways).metadata()).orientation).toBe(6);

    const resized = await resizePhoto(sideways);

    expect(sizeOf(resized)).toStrictEqual({ width: 20, height: 40 });
    expect((await sharp(resized).metadata()).orientation).toBeUndefined();
  });

  it("should bring a large photo under the size limit at the target long edge", async () => {
    const large = await sharp({
      create: {
        width: 4000,
        height: 3000,
        channels: 3,
        background: "#808080",
        noise: { type: "gaussian", mean: 128, sigma: 60 },
      },
    })
      .jpeg({ quality: 95 })
      .toBuffer();
    expect(large.length).toBeGreaterThan(PHOTO_MAX_BYTES);

    const resized = await resizePhoto(large);

    expect(resized.length).toBeLessThan(PHOTO_MAX_BYTES);
    const { width, height } = sizeOf(resized);
    expect(Math.max(width, height)).toBe(PHOTO_TARGET_LONG_EDGE_PX);
  });
});
