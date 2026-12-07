import { describe, expect, it } from "vitest";

import { choosePhotoPictureSize } from "../../src/photoLog";

const IOS_SIZES = [
  "3840x2160",
  "1920x1080",
  "1280x720",
  "640x480",
  "352x288",
  "Photo",
  "High",
  "Medium",
  "Low",
];

describe("choosePhotoPictureSize", () => {
  it("should choose 1280x720 from the sizes iOS lists", () => {
    expect(choosePhotoPictureSize(IOS_SIZES)).toBe("1280x720");
  });

  it("should choose the largest area whose long edge fits the target", () => {
    expect(choosePhotoPictureSize(["4032x3024", "1600x1200", "1280x960", "640x480"])).toBe(
      "1280x960",
    );
  });

  it("should choose the smallest long edge when none fits", () => {
    expect(choosePhotoPictureSize(["4032x3024", "2048x1536"])).toBe("2048x1536");
  });

  it("should return undefined when nothing parses", () => {
    expect(choosePhotoPictureSize(["Photo", "High"])).toBeUndefined();
  });

  it("should return undefined for an empty list", () => {
    expect(choosePhotoPictureSize([])).toBeUndefined();
  });

  it.each(["0x720", "1280x0", "-1280x720", "1280x720x3", "1280X720", "12.5x720", "1280 x 720", ""])(
    "should skip %j as not a size",
    (entry) => {
      expect(choosePhotoPictureSize([entry, "640x480"])).toBe("640x480");
    },
  );

  it("should skip a size whose digits are too many to be a safe integer", () => {
    const hugeEdge = "9".repeat(400);

    expect(choosePhotoPictureSize([`${hugeEdge}x720`, `1280x${hugeEdge}`, "2048x1536"])).toBe(
      "2048x1536",
    );
    expect(choosePhotoPictureSize([`${hugeEdge}x720`, `1280x${hugeEdge}`])).toBeUndefined();
  });

  it("should give the same answer in any order", () => {
    const sizes = ["4032x3024", "1600x1200", "1280x960", "1280x720", "720x1280", "640x480"];

    expect(choosePhotoPictureSize([...sizes].reverse())).toBe(choosePhotoPictureSize(sizes));
    expect(choosePhotoPictureSize([...sizes.slice(3), ...sizes.slice(0, 3)])).toBe(
      choosePhotoPictureSize(sizes),
    );
  });

  it("should give the same answer in any order when the fallback sizes tie", () => {
    expect(choosePhotoPictureSize(["2048x1536", "2048x1024"])).toBe(
      choosePhotoPictureSize(["2048x1024", "2048x1536"]),
    );
  });
});
