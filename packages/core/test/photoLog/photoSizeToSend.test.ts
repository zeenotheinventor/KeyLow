import { describe, expect, it } from "vitest";

import { PHOTO_TARGET_LONG_EDGE_PX, photoSizeToSend } from "../../src/photoLog";

describe("photoSizeToSend", () => {
  it.each([
    [1_280, 720],
    [720, 1_280],
    [1_280, 1_280],
    [640, 480],
    [1, 1],
  ])("should leave %i x %i unchanged, as its long edge is at or under the target", (w, h) => {
    expect(photoSizeToSend(w, h)).toEqual({ width: w, height: h });
  });

  it.each([
    [4_032, 3_024, 1_280, 960],
    [3_024, 4_032, 960, 1_280],
    [1_920, 1_080, 1_280, 720],
    [4_000, 4_000, 1_280, 1_280],
  ])("should scale %i x %i to %i x %i with the shape kept", (w, h, width, height) => {
    expect(photoSizeToSend(w, h)).toEqual({ width, height });
  });

  it("should round the short side to the nearest whole pixel: 1,281 x 720 gives 1,280 x 719", () => {
    // 720 * 1,280 / 1,281 = 719.4, which rounds to 719.
    expect(photoSizeToSend(1_281, 720)).toEqual({ width: 1_280, height: 719 });
  });

  it("should round half up", () => {
    // 3 * 1,280 / 2,560 = 1.5, which rounds to 2.
    expect(photoSizeToSend(2_560, 3)).toEqual({ width: 1_280, height: 2 });
  });

  it("should never make a side 0", () => {
    expect(photoSizeToSend(5_000, 1)).toEqual({ width: 1_280, height: 1 });
    expect(photoSizeToSend(1, 5_000)).toEqual({ width: 1, height: 1_280 });
  });

  it("should give the long edge exactly the target for any size over it", () => {
    for (const [w, h] of [
      [1_281, 1_000],
      [3_333, 2_222],
      [9_999, 7],
    ] as const) {
      const size = photoSizeToSend(w, h);

      expect(Math.max(size.width, size.height)).toBe(PHOTO_TARGET_LONG_EDGE_PX);
      expect(Number.isInteger(size.width) && Number.isInteger(size.height)).toBe(true);
    }
  });
});
