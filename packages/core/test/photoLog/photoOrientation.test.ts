import { describe, expect, it } from "vitest";

import { PNG_HEADER, exifSegment } from "./jpegFixtures";
import { buildJpegWith, exifOrientationSegment } from "./orientationFixtures";
import { planPhotoTurn, readJpegOrientation, turnForOrientation } from "../../src/photoLog";

// A 40 wide, 30 high picture. Each row is an Exif Orientation, the size after the turn, the matrix that moves a
// source point (x, y) to (a x + b y + c, d x + e y + f) as [a, b, c, d, e, f, 0, 0, 1], and where the source's
// top left corner lands (the Exif specification's own words for each value).
const WIDTH = 40;
const HEIGHT = 30;
const TABLE = [
  {
    orientation: 1,
    name: "upright",
    width: 40,
    height: 30,
    matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    topLeft: [0, 0],
  },
  {
    orientation: 2,
    name: "mirrored left to right",
    width: 40,
    height: 30,
    matrix: [-1, 0, 40, 0, 1, 0, 0, 0, 1],
    topLeft: [40, 0],
  },
  {
    orientation: 3,
    name: "turned 180 degrees",
    width: 40,
    height: 30,
    matrix: [-1, 0, 40, 0, -1, 30, 0, 0, 1],
    topLeft: [40, 30],
  },
  {
    orientation: 4,
    name: "mirrored top to bottom",
    width: 40,
    height: 30,
    matrix: [1, 0, 0, 0, -1, 30, 0, 0, 1],
    topLeft: [0, 30],
  },
  {
    orientation: 5,
    name: "mirrored along the main diagonal",
    width: 30,
    height: 40,
    matrix: [0, 1, 0, 1, 0, 0, 0, 0, 1],
    topLeft: [0, 0],
  },
  {
    orientation: 6,
    name: "turned 90 degrees clockwise",
    width: 30,
    height: 40,
    matrix: [0, -1, 30, 1, 0, 0, 0, 0, 1],
    topLeft: [30, 0],
  },
  {
    orientation: 7,
    name: "mirrored along the other diagonal",
    width: 30,
    height: 40,
    matrix: [0, -1, 30, -1, 0, 40, 0, 0, 1],
    topLeft: [30, 40],
  },
  {
    orientation: 8,
    name: "turned 90 degrees anticlockwise",
    width: 30,
    height: 40,
    matrix: [0, 1, 0, -1, 0, 40, 0, 0, 1],
    topLeft: [0, 40],
  },
] as const;

const apply = (matrix: readonly number[], x: number, y: number) => [
  (matrix[0] ?? 0) * x + (matrix[1] ?? 0) * y + (matrix[2] ?? 0),
  (matrix[3] ?? 0) * x + (matrix[4] ?? 0) * y + (matrix[5] ?? 0),
];

describe("turnForOrientation", () => {
  it.each(TABLE)(
    "should read Orientation $orientation as $name, $width x $height after it",
    ({ orientation, width, height, matrix }) => {
      expect(turnForOrientation(orientation, WIDTH, HEIGHT)).toEqual({ width, height, matrix });
    },
  );

  it.each(TABLE)(
    "should land the source's top left corner of Orientation $orientation at $topLeft",
    ({ orientation, topLeft }) => {
      const turn = turnForOrientation(orientation, WIDTH, HEIGHT);

      expect(apply(turn?.matrix ?? [], 0, 0)).toEqual(topLeft);
    },
  );

  it.each(TABLE)(
    "should keep every corner of the source inside the turned picture for Orientation $orientation",
    ({ orientation }) => {
      const turn = turnForOrientation(orientation, WIDTH, HEIGHT);

      for (const [x, y] of [
        [0, 0],
        [WIDTH, 0],
        [0, HEIGHT],
        [WIDTH, HEIGHT],
      ] as const) {
        const [turnedX = -1, turnedY = -1] = apply(turn?.matrix ?? [], x, y);
        expect(turnedX).toBeGreaterThanOrEqual(0);
        expect(turnedX).toBeLessThanOrEqual(turn?.width ?? 0);
        expect(turnedY).toBeGreaterThanOrEqual(0);
        expect(turnedY).toBeLessThanOrEqual(turn?.height ?? 0);
      }
    },
  );

  it.each([0, 9, -1, 6.5, Number.NaN])(
    "should give no turn for the value %s, which is not an Orientation",
    (value) => {
      expect(turnForOrientation(value, WIDTH, HEIGHT)).toBeNull();
    },
  );
});

describe("readJpegOrientation", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("should read Orientation %i from big endian Exif", (value) => {
    const bytes = buildJpegWith(40, 30, [exifOrientationSegment(value)]);

    expect(readJpegOrientation(bytes)).toBe(value);
  });

  it("should read little endian Exif", () => {
    const bytes = buildJpegWith(40, 30, [exifOrientationSegment(6, { order: "little" })]);

    expect(readJpegOrientation(bytes)).toBe(6);
  });

  it("should find the orientation after other tags in the same directory", () => {
    const bytes = buildJpegWith(40, 30, [
      exifOrientationSegment(8, { otherTags: [0x010f, 0x0110] }),
    ]);

    expect(readJpegOrientation(bytes)).toBe(8);
  });

  it("should give null for a JPEG with no Exif", () => {
    expect(readJpegOrientation(buildJpegWith(40, 30))).toBeNull();
  });

  it("should give null for Exif that holds no orientation", () => {
    expect(readJpegOrientation(buildJpegWith(40, 30, [exifSegment]))).toBeNull();
  });

  it("should give null for an orientation that is not a SHORT", () => {
    const bytes = buildJpegWith(40, 30, [exifOrientationSegment(6, { orientationType: 4 })]);

    expect(readJpegOrientation(bytes)).toBeNull();
  });

  it("should give null for Exif cut short in its directory", () => {
    const whole = exifOrientationSegment(6);
    const cut = [...whole.slice(0, 20)];
    cut[3] = cut.length - 2;

    expect(readJpegOrientation(buildJpegWith(40, 30, [cut]))).toBeNull();
  });

  it("should give null for bytes that are not a JPEG", () => {
    expect(readJpegOrientation(PNG_HEADER)).toBeNull();
    expect(readJpegOrientation(new Uint8Array())).toBeNull();
  });
});

describe("planPhotoTurn", () => {
  it("should plan the turn of a 40 x 30 JPEG with Orientation 6 as 30 x 40", () => {
    const bytes = buildJpegWith(40, 30, [exifOrientationSegment(6)]);

    expect(planPhotoTurn(bytes)).toEqual({
      kind: "turn",
      sourceWidth: 40,
      sourceHeight: 30,
      width: 30,
      height: 40,
      matrix: [0, -1, 30, 1, 0, 0, 0, 0, 1],
    });
  });

  it("should plan a turn for every Orientation from 2 to 8", () => {
    for (const { orientation, width, height } of TABLE.slice(1)) {
      const plan = planPhotoTurn(
        buildJpegWith(WIDTH, HEIGHT, [exifOrientationSegment(orientation)]),
      );

      expect(plan).toMatchObject({ kind: "turn", width, height });
    }
  });

  it("should keep a JPEG with no Exif", () => {
    expect(planPhotoTurn(buildJpegWith(40, 30))).toEqual({ kind: "keep" });
  });

  it("should keep a JPEG with Orientation 1", () => {
    expect(planPhotoTurn(buildJpegWith(40, 30, [exifOrientationSegment(1)]))).toEqual({
      kind: "keep",
    });
  });

  it("should keep a JPEG whose Orientation is not 1 to 8", () => {
    expect(planPhotoTurn(buildJpegWith(40, 30, [exifOrientationSegment(9)]))).toEqual({
      kind: "keep",
    });
  });

  it("should keep bytes that are not a JPEG", () => {
    expect(planPhotoTurn(PNG_HEADER)).toEqual({ kind: "keep" });
    expect(planPhotoTurn(new TextEncoder().encode("synthetic photo bytes"))).toEqual({
      kind: "keep",
    });
  });
});
