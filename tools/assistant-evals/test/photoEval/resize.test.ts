import { readJpeg, stripJpegMetadata } from "@keylow/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { solidJpeg } from "./support.ts";
import { resizePhoto } from "../../src/photoEval/resize.ts";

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
    expect(stripJpegMetadata(withExif).length).toBeLessThan(withExif.length);

    const resized = await resizePhoto(withExif);

    expect(stripJpegMetadata(resized)).toStrictEqual(resized);
    expect(Buffer.from(resized).includes("Exif")).toBe(false);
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
});
