import { describe, expect, it } from "vitest";

import { PNG_HEADER } from "./jpegFixtures";
import { buildJpegWith, exifOrientationSegment } from "./orientationFixtures";
import { planPhotoDraw } from "../../src/photoLog";

const apply = (matrix: readonly number[], x: number, y: number) => [
  (matrix[0] ?? 0) * x + (matrix[1] ?? 0) * y + (matrix[2] ?? 0),
  (matrix[3] ?? 0) * x + (matrix[4] ?? 0) * y + (matrix[5] ?? 0),
];

const tagged = (width: number, height: number, orientation: number) =>
  buildJpegWith(width, height, [exifOrientationSegment(orientation)]);

describe("planPhotoDraw", () => {
  it("should keep a small photo with no Orientation", () => {
    expect(planPhotoDraw(buildJpegWith(1_280, 720))).toEqual({ kind: "keep" });
  });

  it("should keep a small photo with Orientation 1 or a value outside 1 to 8", () => {
    expect(planPhotoDraw(tagged(640, 480, 1))).toEqual({ kind: "keep" });
    expect(planPhotoDraw(tagged(640, 480, 9))).toEqual({ kind: "keep" });
  });

  it("should keep bytes that are not a JPEG, however big they are", () => {
    expect(planPhotoDraw(new Uint8Array([1, 2, 3]))).toEqual({ kind: "keep" });
    expect(planPhotoDraw(PNG_HEADER)).toEqual({ kind: "keep" });
    expect(planPhotoDraw(new TextEncoder().encode("synthetic photo bytes"))).toEqual({
      kind: "keep",
    });
    expect(planPhotoDraw(new Uint8Array())).toEqual({ kind: "keep" });
  });

  it("should keep a small photo whose Orientation is 0", () => {
    expect(planPhotoDraw(tagged(640, 480, 0))).toEqual({ kind: "keep" });
  });

  it.each([
    { orientation: 2, width: 40, height: 30 },
    { orientation: 3, width: 40, height: 30 },
    { orientation: 4, width: 40, height: 30 },
    { orientation: 5, width: 30, height: 40 },
    { orientation: 6, width: 30, height: 40 },
    { orientation: 7, width: 30, height: 40 },
    { orientation: 8, width: 30, height: 40 },
  ])(
    "should plan a turn to $width x $height for a small 40 x 30 photo with Orientation $orientation",
    ({ orientation, width, height }) => {
      expect(planPhotoDraw(tagged(40, 30, orientation))).toMatchObject({
        kind: "draw",
        change: "upright",
        width,
        height,
      });
    },
  );

  // 1,281 x 720 shrinks to 1,280 x 719, so the two sides scale by different amounts.
  it("should scale each side by its own amount when the shrink is not uniform", () => {
    expect(planPhotoDraw(buildJpegWith(1_281, 720))).toEqual({
      kind: "draw",
      change: "smaller",
      sourceWidth: 1_281,
      sourceHeight: 720,
      width: 1_280,
      height: 719,
      matrix: [1_280 / 1_281, 0, 0, 0, 719 / 720, 0, 0, 0, 1],
    });
  });

  it("should apply the scales of the turned picture, not of the source, with Orientation 6", () => {
    // Turned it is 720 x 1,281 and goes to 719 x 1,280. The turn is [0, -1, 720, 1, 0, 0].
    expect(planPhotoDraw(tagged(1_281, 720, 6))).toEqual({
      kind: "draw",
      change: "upright and smaller",
      sourceWidth: 1_281,
      sourceHeight: 720,
      width: 719,
      height: 1_280,
      matrix: [0, -(719 / 720), 720 * (719 / 720), 1_280 / 1_281, 0, 0, 0, 0, 1],
    });
  });

  it("should apply the scales of the turned picture, not of the source, with Orientation 8", () => {
    // The turn is [0, 1, 0, -1, 0, 1,281].
    expect(planPhotoDraw(tagged(1_281, 720, 8))).toEqual({
      kind: "draw",
      change: "upright and smaller",
      sourceWidth: 1_281,
      sourceHeight: 720,
      width: 719,
      height: 1_280,
      matrix: [0, 719 / 720, 0, -(1_280 / 1_281), 0, 1_281 * (1_280 / 1_281), 0, 0, 1],
    });
  });

  it("should plan only a turn for a small photo, with the matrix the turn alone gives", () => {
    expect(planPhotoDraw(tagged(40, 30, 6))).toEqual({
      kind: "draw",
      change: "upright",
      sourceWidth: 40,
      sourceHeight: 30,
      width: 30,
      height: 40,
      matrix: [0, -1, 30, 1, 0, 0, 0, 0, 1],
    });
  });

  it("should plan only a shrink for a big photo with no Orientation", () => {
    expect(planPhotoDraw(buildJpegWith(4_032, 3_024))).toEqual({
      kind: "draw",
      change: "smaller",
      sourceWidth: 4_032,
      sourceHeight: 3_024,
      width: 1_280,
      height: 960,
      matrix: [1_280 / 4_032, 0, 0, 0, 960 / 3_024, 0, 0, 0, 1],
    });
  });

  it("should plan a shrink for a big photo with Orientation 1 or a value outside 1 to 8", () => {
    expect(planPhotoDraw(tagged(4_032, 3_024, 1))).toMatchObject({ kind: "draw", width: 1_280 });
    expect(planPhotoDraw(tagged(4_032, 3_024, 9))).toMatchObject({ kind: "draw", width: 1_280 });
  });

  it("should plan the turn and the shrink together for a big photo with Orientation 6", () => {
    const plan = planPhotoDraw(tagged(4_032, 3_024, 6));

    expect(plan).toMatchObject({
      kind: "draw",
      change: "upright and smaller",
      sourceWidth: 4_032,
      sourceHeight: 3_024,
      width: 960,
      height: 1_280,
    });
    if (plan.kind === "draw") {
      // The source's top left corner lands at the top right of the turned, shrunk picture.
      expect(apply(plan.matrix, 0, 0)).toEqual([960, 0]);
      // The bottom right corner lands at the bottom left.
      expect(apply(plan.matrix, 4_032, 3_024)[0]).toBeCloseTo(0);
      expect(apply(plan.matrix, 4_032, 3_024)[1]).toBeCloseTo(1_280);
    }
  });

  it.each([2, 3, 4, 5, 6, 7, 8])(
    "should keep every corner inside the output for a big photo with Orientation %i",
    (orientation) => {
      const plan = planPhotoDraw(tagged(4_032, 3_024, orientation));

      expect(plan.kind).toBe("draw");
      if (plan.kind === "draw") {
        for (const [x, y] of [
          [0, 0],
          [4_032, 0],
          [0, 3_024],
          [4_032, 3_024],
        ] as const) {
          const [ox = -1, oy = -1] = apply(plan.matrix, x, y);
          expect(ox).toBeGreaterThanOrEqual(-1e-9);
          expect(ox).toBeLessThanOrEqual(plan.width + 1e-9);
          expect(oy).toBeGreaterThanOrEqual(-1e-9);
          expect(oy).toBeLessThanOrEqual(plan.height + 1e-9);
        }
      }
    },
  );
});
