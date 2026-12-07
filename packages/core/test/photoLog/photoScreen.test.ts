import { describe, expect, it } from "vitest";

import { PHOTO_ASSISTANT_LEAD_LINES } from "../../src/copy";
import { describePhotoNotice, photoGateOf, photoScreenOf } from "../../src/photoLog";

import type { AssistantNotice } from "../../src/assistant";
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

  it.each([
    [
      { code: "day_limit", resetsAt: "2026-12-09T00:00:00Z" },
      { screen: "day_limit", resetsAt: "2026-12-09T00:00:00Z" },
    ],
    [
      { code: "resting", resumesOn: "2027-01-01" },
      { screen: "resting", resumesOn: "2027-01-01" },
    ],
    [{ code: "switched_off" }, { screen: "switched_off" }],
    [{ code: "consent_needed" }, { screen: "consent_needed" }],
    [{ code: "plus" }, { screen: "plus" }],
    [{ code: "turn_failed" }, { screen: "failed", photoIsOff: false }],
  ] satisfies [AssistantNotice, ReturnType<typeof photoScreenOf>][])(
    "should give the board of the %j notice",
    (notice, screen) => {
      expect(photoScreenOf({ kind: "notice", notice })).toEqual(screen);
    },
  );

  it("should give cancelled for a cancelled photo, which shows nothing", () => {
    expect(photoScreenOf(outcomes.cancelled)).toEqual({ screen: "cancelled" });
  });
});

describe("photoGateOf", () => {
  it.each([
    [{ code: "switched_off" }, { screen: "switched_off" }],
    [{ code: "consent_needed" }, { screen: "consent_needed" }],
    [{ code: "plus" }, { screen: "plus" }],
  ] satisfies [AssistantNotice, ReturnType<typeof photoGateOf>][])(
    "should stop the camera for the %j status",
    (notice, gate) => {
      expect(photoGateOf({ notice })).toEqual(gate);
    },
  );

  it.each([
    ["an open status", { notice: null }],
    [
      "a day limit, which only the server's answer to a photo decides",
      {
        notice: { code: "day_limit", resetsAt: "2026-12-09T00:00:00Z" },
      },
    ],
    ["a resting status", { notice: { code: "resting", resumesOn: "2027-01-01" } }],
    ["a failed turn", { notice: { code: "turn_failed" } }],
    ["a status that is not known", undefined],
  ] satisfies [string, Parameters<typeof photoGateOf>[0]][])(
    "should go on to the camera for %s",
    (_name, status) => {
      expect(photoGateOf(status)).toEqual({ screen: "camera" });
    },
  );
});

describe("describePhotoNotice", () => {
  it("should word the day limit with the lead line, then the assistant's own words, in the person's time zone", () => {
    expect(
      describePhotoNotice(
        { screen: "day_limit", resetsAt: "2026-07-09T00:00:00Z" },
        "Europe/London",
      ),
    ).toEqual({
      title: "You have used today's turns",
      lines: [
        PHOTO_ASSISTANT_LEAD_LINES.day_limit,
        "The assistant is back at 1 am. Logging, search and quick add work as normal.",
      ],
    });
  });

  it("should word resting with its date", () => {
    expect(describePhotoNotice({ screen: "resting", resumesOn: "2027-01-01" }, "UTC")).toEqual({
      title: "The assistant is resting until 1 January",
      lines: [
        PHOTO_ASSISTANT_LEAD_LINES.resting,
        "It has reached this month's limit. Your conversations are kept. Everything else in Ki-Lo works as normal.",
      ],
    });
  });

  it("should word switched off", () => {
    expect(describePhotoNotice({ screen: "switched_off" }, "UTC")).toEqual({
      title: "The assistant is switched off for now",
      lines: [
        PHOTO_ASSISTANT_LEAD_LINES.switched_off,
        "Try again later. Everything else in Ki-Lo works as normal.",
      ],
    });
  });

  it("should word plus as the assistant words it, under the lead line switched off uses", () => {
    expect(describePhotoNotice({ screen: "plus" }, "UTC")).toEqual({
      title: "The assistant is part of Ki-Lo Plus",
      lines: [
        PHOTO_ASSISTANT_LEAD_LINES.switched_off,
        "Your account does not include Ki-Lo Plus at the moment. Logging, search and quick add work as normal.",
      ],
    });
  });
});
