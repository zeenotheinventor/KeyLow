import { describe, expect, it } from "vitest";

import { photoScreenOf } from "../../src/photoLog";

import type { PhotoClientOutcome, PhotoReadItem } from "../../src/photoLog";

const notFoundItem: PhotoReadItem = { status: "not_found", words: "green sauce", grams: 20 };

// One outcome for each kind of the client's union. A `Record` keyed by the kind fails the type check when a
// kind is added to the union and left out here, so the mapping cannot silently miss one.
const outcomes = {
  foods: { kind: "foods", items: [notFoundItem] },
  no_food: { kind: "no_food" },
  unclear: { kind: "unclear" },
  photo_off: { kind: "photo_off" },
  too_large: { kind: "too_large" },
  not_a_photo: { kind: "not_a_photo" },
  refused: { kind: "refused" },
  timed_out: { kind: "timed_out" },
  failed: { kind: "failed" },
  notice: { kind: "notice", notice: { code: "switched_off" } },
  offline: { kind: "offline" },
  cancelled: { kind: "cancelled" },
} satisfies Record<PhotoClientOutcome["kind"], PhotoClientOutcome>;

describe("photoScreenOf", () => {
  it("should carry the items of a photo that found foods", () => {
    expect(photoScreenOf(outcomes.foods)).toEqual({ screen: "foods", items: [notFoundItem] });
  });

  it.each(["no_food", "unclear", "too_large", "offline"] as const)(
    "should show its own result for %s",
    (kind) => {
      expect(photoScreenOf(outcomes[kind])).toEqual({ screen: kind });
    },
  );

  it.each(["refused", "timed_out", "not_a_photo", "failed"] as const)(
    "should show the one failed result for %s, which says nothing of the photo's switch",
    (kind) => {
      expect(photoScreenOf(outcomes[kind])).toEqual({ screen: "failed", photoIsOff: false });
    },
  );

  it("should show failed for photo_off and say the photo switch is off, so the app can refresh it", () => {
    expect(photoScreenOf(outcomes.photo_off)).toEqual({ screen: "failed", photoIsOff: true });
  });

  it("should carry the notice for the screen that shows it", () => {
    expect(photoScreenOf(outcomes.notice)).toEqual({
      screen: "notice",
      notice: { code: "switched_off" },
    });
  });

  it("should give cancelled for a cancelled photo, which shows nothing", () => {
    expect(photoScreenOf(outcomes.cancelled)).toEqual({ screen: "cancelled" });
  });
});
