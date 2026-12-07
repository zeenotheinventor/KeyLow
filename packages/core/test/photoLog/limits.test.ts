import { describe, expect, it } from "vitest";

import {
  PHOTO_MAX_BASE64_CHARACTERS,
  PHOTO_GRAMS_STEP,
  PHOTO_ITEM_NAME_MAX_CHARACTERS,
  PHOTO_JPEG_QUALITY,
  PHOTO_LIQUID_GRAMS_PER_ML,
  PHOTO_MAX_BYTES,
  PHOTO_MAX_ITEMS,
  PHOTO_MAX_ITEM_GRAMS,
  PHOTO_MAX_LONG_EDGE_PX,
  PHOTO_MAX_REQUEST_BYTES,
  PHOTO_PICK_TIMEOUT_MS,
  PHOTO_READ_TIMEOUT_MS,
  PHOTO_ROUTE_DEADLINE_MS,
  PHOTO_TARGET_LONG_EDGE_PX,
  base64ToBytes,
  bytesToBase64,
} from "../../src/photoLog";

describe("the photo limits", () => {
  it("should aim for a long edge of 1,280 px", () => {
    expect(PHOTO_TARGET_LONG_EDGE_PX).toBe(1_280);
  });

  it("should allow a long edge of at most 1,600 px", () => {
    expect(PHOTO_MAX_LONG_EDGE_PX).toBe(1_600);
  });

  it("should compress at 0.7", () => {
    expect(PHOTO_JPEG_QUALITY).toBe(0.7);
  });

  it("should allow at most 1,500,000 bytes of JPEG", () => {
    expect(PHOTO_MAX_BYTES).toBe(1_500_000);
  });

  it("should allow at most 2,000,000 base64 characters of photo", () => {
    expect(PHOTO_MAX_BASE64_CHARACTERS).toBe(2_000_000);
  });

  describe("the base64 length that stands for PHOTO_MAX_BYTES", () => {
    const photoOfSize = (byteCount: number) => new Uint8Array(byteCount);

    it("should decode a string of exactly the limit to PHOTO_MAX_BYTES bytes", () => {
      const text = "A".repeat(PHOTO_MAX_BASE64_CHARACTERS);

      expect(base64ToBytes(text)?.length).toBe(PHOTO_MAX_BYTES);
    });

    it("should be longer than the limit for one byte more, padded", () => {
      const padded = bytesToBase64(photoOfSize(PHOTO_MAX_BYTES + 1));

      expect(padded.length).toBeGreaterThan(PHOTO_MAX_BASE64_CHARACTERS);
    });

    it("should be longer than the limit for one byte more, unpadded", () => {
      const unpadded = bytesToBase64(photoOfSize(PHOTO_MAX_BYTES + 1)).replace(/=+$/, "");

      expect(unpadded.length).toBeGreaterThan(PHOTO_MAX_BASE64_CHARACTERS);
    });
  });

  it("should allow a request body of at most 2,100,000 bytes", () => {
    expect(PHOTO_MAX_REQUEST_BYTES).toBe(2_100_000);
  });

  it("should leave room for the base64 of the largest photo and the JSON around it", () => {
    expect(PHOTO_MAX_REQUEST_BYTES).toBeGreaterThan(Math.ceil(PHOTO_MAX_BYTES / 3) * 4);
  });

  it("should allow at most 12 foods in a photo", () => {
    expect(PHOTO_MAX_ITEMS).toBe(12);
  });

  it("should allow at most 2,000 g of one food", () => {
    expect(PHOTO_MAX_ITEM_GRAMS).toBe(2_000);
  });

  it("should allow a food name of 80 characters", () => {
    expect(PHOTO_ITEM_NAME_MAX_CHARACTERS).toBe(80);
  });

  it("should round an estimate to 5 g", () => {
    expect(PHOTO_GRAMS_STEP).toBe(5);
  });

  it("should count 1 g as 1 ml for a food stored per 100 ml", () => {
    expect(PHOTO_LIQUID_GRAMS_PER_ML).toBe(1);
  });

  it("should give the image call 30 seconds", () => {
    expect(PHOTO_READ_TIMEOUT_MS).toBe(30_000);
  });

  it("should give the pick call 10 seconds", () => {
    expect(PHOTO_PICK_TIMEOUT_MS).toBe(10_000);
  });

  it("should give the whole route 45 seconds", () => {
    expect(PHOTO_ROUTE_DEADLINE_MS).toBe(45_000);
  });

  it("should end the route before the app gives up on a function call at 60,000 ms", () => {
    const functionsRequestTimeoutMs = 60_000;

    expect(PHOTO_ROUTE_DEADLINE_MS).toBeLessThan(functionsRequestTimeoutMs);
  });
});
