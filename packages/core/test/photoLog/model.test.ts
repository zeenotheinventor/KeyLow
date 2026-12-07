import { describe, expect, it } from "vitest";

import {
  DEFAULT_PHOTO_EFFORT,
  DEFAULT_PHOTO_MODEL,
  PHOTO_EFFORTS,
  PHOTO_MODELS,
  photoEffortOf,
  photoModelOf,
  photoModelTakesFallbacks,
} from "../../src/photoLog";

describe("the photo model lists", () => {
  it("should allow Opus 5.5 and Haiku 5.5", () => {
    expect(PHOTO_MODELS).toEqual(["claude-opus-5-5", "claude-haiku-5-5"]);
  });

  it("should allow the low and medium efforts", () => {
    expect(PHOTO_EFFORTS).toEqual(["low", "medium"]);
  });

  it("should default to Opus 5.5", () => {
    expect(DEFAULT_PHOTO_MODEL).toBe("claude-opus-5-5");
  });

  it("should default to the low effort", () => {
    expect(DEFAULT_PHOTO_EFFORT).toBe("low");
  });
});

describe("photoModelOf", () => {
  it("should return a model on the list", () => {
    expect(photoModelOf("claude-haiku-5-5")).toBe("claude-haiku-5-5");
  });

  it("should trim and lower-case the value", () => {
    expect(photoModelOf("  Claude-Haiku-5-5\n")).toBe("claude-haiku-5-5");
  });

  it.each([undefined, "", "   ", "claude-opus-4", "gpt"])(
    "should return the default for %j, never an error",
    (raw) => {
      expect(photoModelOf(raw)).toBe(DEFAULT_PHOTO_MODEL);
    },
  );
});

describe("photoEffortOf", () => {
  it("should return an effort on the list, trimmed and lower-cased", () => {
    expect(photoEffortOf(" Medium ")).toBe("medium");
  });

  it.each([undefined, "", "high", "mediun"])("should return the default for %j", (raw) => {
    expect(photoEffortOf(raw)).toBe(DEFAULT_PHOTO_EFFORT);
  });
});

describe("photoModelTakesFallbacks", () => {
  it("should be true for Opus 5.5", () => {
    expect(photoModelTakesFallbacks("claude-opus-5-5")).toBe(true);
  });

  it("should be false for Haiku 5.5", () => {
    expect(photoModelTakesFallbacks("claude-haiku-5-5")).toBe(false);
  });
});
