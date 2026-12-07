import { describe, expect, it } from "vitest";

import { CAMERA_SYSTEM_PURPOSE } from "../../src/copy";

describe("the iOS camera purpose string", () => {
  it("should pin the sentence the system shows when it asks for the camera", () => {
    expect(CAMERA_SYSTEM_PURPOSE).toBe(
      "Ki-Lo uses the camera to scan food barcodes and to take photos of your meals so it can name the foods for you.",
    );
  });

  it("should name both uses of the camera, because App Review checks it against each", () => {
    expect(CAMERA_SYSTEM_PURPOSE).toContain("scan food barcodes");
    expect(CAMERA_SYSTEM_PURPOSE).toContain("photos of your meals");
  });

  it("should say Ki-Lo", () => {
    expect(CAMERA_SYSTEM_PURPOSE).toContain("Ki-Lo");
  });

  it("should have no em dash, double hyphen or semicolon", () => {
    expect(CAMERA_SYSTEM_PURPOSE).not.toMatch(/—|--|;/);
  });
});
