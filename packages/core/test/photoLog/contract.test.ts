import { describe, expect, it } from "vitest";

import { testRice, testRicePortions } from "./photoFixtures";
import {
  PHOTO_ITEM_NAME_MAX_CHARACTERS,
  PHOTO_MAX_ITEMS,
  PHOTO_MAX_ITEM_GRAMS,
  PHOTO_MAX_REQUEST_BYTES,
  photoFeaturesSchema,
  photoModelAnswerSchema,
  photoReadRequestSchema,
  photoReadResultSchema,
  readPhotoModelAnswer,
} from "../../src/photoLog";

import type { PhotoClientOutcome } from "../../src/photoLog";

describe("photoReadRequestSchema", () => {
  it("should accept a base64 image", () => {
    expect(photoReadRequestSchema.safeParse({ image: "Zm9vYmFy" }).success).toBe(true);
  });

  it("should accept base64 with padding and the plus and slash characters", () => {
    expect(photoReadRequestSchema.safeParse({ image: "+//+Zg==" }).success).toBe(true);
  });

  it("should refuse an extra key", () => {
    expect(photoReadRequestSchema.safeParse({ image: "Zm9v", date: "2026-12-07" }).success).toBe(
      false,
    );
  });

  it("should refuse a string with characters that are not base64", () => {
    expect(photoReadRequestSchema.safeParse({ image: "Zm9v YmFy" }).success).toBe(false);
    expect(photoReadRequestSchema.safeParse({ image: "data:image/jpeg;base64,Zm9v" }).success).toBe(
      false,
    );
  });

  it("should refuse a missing image or one that is not a string", () => {
    expect(photoReadRequestSchema.safeParse({}).success).toBe(false);
    expect(photoReadRequestSchema.safeParse({ image: 12 }).success).toBe(false);
  });

  it("should accept a string exactly at the limit", () => {
    expect(
      photoReadRequestSchema.safeParse({ image: "A".repeat(PHOTO_MAX_REQUEST_BYTES) }).success,
    ).toBe(true);
  });

  it("should refuse a string one character over the limit", () => {
    expect(
      photoReadRequestSchema.safeParse({ image: "A".repeat(PHOTO_MAX_REQUEST_BYTES + 1) }).success,
    ).toBe(false);
  });
});

const answerOf = (overrides: Record<string, unknown>) => ({
  image: "food",
  items: [{ name: "Test rice", grams: 150 }],
  ...overrides,
});

describe("readPhotoModelAnswer", () => {
  it("should read a food answer", () => {
    expect(readPhotoModelAnswer(answerOf({}))).toEqual({
      image: "food",
      items: [{ name: "Test rice", grams: 150 }],
    });
  });

  it("should accept 12 items", () => {
    const items = Array.from({ length: PHOTO_MAX_ITEMS }, () => ({
      name: "Test rice",
      grams: 150,
    }));

    expect(readPhotoModelAnswer(answerOf({ items }))?.items).toHaveLength(12);
  });

  it("should return null for 13 items", () => {
    const items = Array.from({ length: PHOTO_MAX_ITEMS + 1 }, () => ({
      name: "Test rice",
      grams: 150,
    }));

    expect(readPhotoModelAnswer(answerOf({ items }))).toBeNull();
  });

  it.each([0, 0.5, PHOTO_MAX_ITEM_GRAMS + 1, -10, Number.NaN, "150"])(
    "should return null for grams of %j",
    (grams) => {
      expect(readPhotoModelAnswer(answerOf({ items: [{ name: "Test rice", grams }] }))).toBeNull();
    },
  );

  it.each([1, 2.5, PHOTO_MAX_ITEM_GRAMS])("should accept grams of %j", (grams) => {
    expect(
      readPhotoModelAnswer(answerOf({ items: [{ name: "Test rice", grams }] })),
    ).not.toBeNull();
  });

  it("should return null for a name of 81 characters", () => {
    const name = "a".repeat(PHOTO_ITEM_NAME_MAX_CHARACTERS + 1);

    expect(readPhotoModelAnswer(answerOf({ items: [{ name, grams: 150 }] }))).toBeNull();
  });

  it("should accept a name of 80 characters", () => {
    const name = "a".repeat(PHOTO_ITEM_NAME_MAX_CHARACTERS);

    expect(readPhotoModelAnswer(answerOf({ items: [{ name, grams: 150 }] }))?.items).toEqual([
      { name, grams: 150 },
    ]);
  });

  it("should trim a name before it counts its characters", () => {
    const name = `  ${"a".repeat(PHOTO_ITEM_NAME_MAX_CHARACTERS)}  `;

    expect(readPhotoModelAnswer(answerOf({ items: [{ name, grams: 150 }] }))?.items[0]?.name).toBe(
      "a".repeat(PHOTO_ITEM_NAME_MAX_CHARACTERS),
    );
  });

  it("should return null for a name that is empty once trimmed", () => {
    expect(readPhotoModelAnswer(answerOf({ items: [{ name: "   ", grams: 150 }] }))).toBeNull();
  });

  it("should return null for an extra unit key on an item", () => {
    expect(
      readPhotoModelAnswer(answerOf({ items: [{ name: "Test rice", grams: 150, unit: "ml" }] })),
    ).toBeNull();
  });

  it("should return null for an extra key on the answer", () => {
    expect(readPhotoModelAnswer(answerOf({ calories: 200 }))).toBeNull();
  });

  it.each([null, undefined, "food", 3, [], {}, { image: "banana", items: [] }])(
    "should return null for %j",
    (raw) => {
      expect(readPhotoModelAnswer(raw)).toBeNull();
    },
  );

  it("should read a food answer with no items as unclear", () => {
    expect(readPhotoModelAnswer(answerOf({ items: [] }))).toEqual({ image: "unclear", items: [] });
  });

  it.each(["no_food", "unclear"])("should drop the items of a %s answer", (image) => {
    expect(readPhotoModelAnswer(answerOf({ image }))).toEqual({ image, items: [] });
  });

  it("should read a no_food answer with no items", () => {
    expect(readPhotoModelAnswer({ image: "no_food", items: [] })).toEqual({
      image: "no_food",
      items: [],
    });
  });
});

describe("photoModelAnswerSchema", () => {
  it("should be the shape the model is asked for, with no reading applied", () => {
    expect(photoModelAnswerSchema.safeParse({ image: "food", items: [] }).success).toBe(true);
  });
});

const matchedItem = {
  status: "matched",
  words: "rice",
  grams: 150,
  food: testRice,
  portions: testRicePortions,
} as const;

const notFoundItem = { status: "not_found", words: "green sauce", grams: 30 } as const;

describe("photoReadResultSchema", () => {
  const examples: Record<string, unknown> = {
    foods: { kind: "foods", items: [matchedItem, notFoundItem] },
    no_food: { kind: "no_food" },
    unclear: { kind: "unclear" },
    photo_off: { kind: "photo_off" },
    too_large: { kind: "too_large" },
    not_a_photo: { kind: "not_a_photo" },
    refused: { kind: "refused" },
    timed_out: { kind: "timed_out" },
    failed: { kind: "failed" },
    notice: { kind: "notice", notice: { code: "plus" } },
  };

  it.each(Object.entries(examples))("should accept a %s result", (_kind, example) => {
    expect(photoReadResultSchema.safeParse(example).success).toBe(true);
  });

  it("should accept a notice that carries a reset time", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "notice",
        notice: { code: "day_limit", resetsAt: "2026-12-08T00:00:00Z" },
      }).success,
    ).toBe(true);
  });

  it("should accept a matched food stored per portion with its count portion", () => {
    const item = {
      ...matchedItem,
      food: { ...testRice, basis: "per_portion" },
      portions: [
        { id: "00000000-0000-4000-8000-0000000000a1", label: "bowl", grams: null, ml: null },
      ],
    };

    expect(photoReadResultSchema.safeParse({ kind: "foods", items: [item] }).success).toBe(true);
  });

  it("should refuse an unknown kind", () => {
    expect(photoReadResultSchema.safeParse({ kind: "banana" }).success).toBe(false);
  });

  it("should refuse an extra key on the food of a matched item", () => {
    const item = { ...matchedItem, food: { ...testRice, price: 2 } };

    expect(photoReadResultSchema.safeParse({ kind: "foods", items: [item] }).success).toBe(false);
  });

  it("should refuse an extra key on a portion of a matched item", () => {
    const item = { ...matchedItem, portions: [{ ...testRicePortions[0], is_default: true }] };

    expect(photoReadResultSchema.safeParse({ kind: "foods", items: [item] }).success).toBe(false);
  });

  it("should refuse an extra key on a matched item", () => {
    const item = { ...matchedItem, kcal: 150 };

    expect(photoReadResultSchema.safeParse({ kind: "foods", items: [item] }).success).toBe(false);
  });

  it("should refuse an extra key beside the items of a foods result", () => {
    expect(
      photoReadResultSchema.safeParse({ kind: "foods", items: [matchedItem], kcal: 150 }).success,
    ).toBe(false);
  });

  it("should refuse an extra key beside the notice of a notice result", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "notice",
        notice: { code: "plus" },
        message: "hello",
      }).success,
    ).toBe(false);
  });

  it("should refuse an extra field on a result with none", () => {
    expect(
      photoReadResultSchema.safeParse({ kind: "failed", reason: "model said no" }).success,
    ).toBe(false);
  });

  it("should refuse a notice with an unknown code", () => {
    expect(
      photoReadResultSchema.safeParse({ kind: "notice", notice: { code: "banana" } }).success,
    ).toBe(false);
  });

  it("should refuse foods with no items", () => {
    expect(photoReadResultSchema.safeParse({ kind: "foods", items: [] }).success).toBe(false);
  });

  it("should refuse foods with 13 items", () => {
    const items = Array.from({ length: PHOTO_MAX_ITEMS + 1 }, () => notFoundItem);

    expect(photoReadResultSchema.safeParse({ kind: "foods", items }).success).toBe(false);
  });

  it("should refuse an item of an unknown status", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "foods",
        items: [{ ...notFoundItem, status: "guessed" }],
      }).success,
    ).toBe(false);
  });

  it("should refuse a not found item that carries a food", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "foods",
        items: [{ ...notFoundItem, food: testRice }],
      }).success,
    ).toBe(false);
  });

  it("should refuse a matched item with no food", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "foods",
        items: [{ status: "matched", words: "rice", grams: 150, portions: [] }],
      }).success,
    ).toBe(false);
  });

  it("should refuse grams the model could not have answered", () => {
    expect(
      photoReadResultSchema.safeParse({
        kind: "foods",
        items: [{ ...notFoundItem, grams: PHOTO_MAX_ITEM_GRAMS + 1 }],
      }).success,
    ).toBe(false);
  });
});

describe("PhotoClientOutcome", () => {
  it("should refuse offline and cancelled as server results, since they never come from the server", () => {
    expect(photoReadResultSchema.safeParse({ kind: "offline" }).success).toBe(false);
    expect(photoReadResultSchema.safeParse({ kind: "cancelled" }).success).toBe(false);
  });

  it("should add offline and cancelled to the server's results for the app", () => {
    const outcomes: PhotoClientOutcome[] = [
      { kind: "failed" },
      { kind: "offline" },
      { kind: "cancelled" },
    ];

    expect(outcomes.map((outcome) => outcome.kind)).toEqual(["failed", "offline", "cancelled"]);
  });
});

describe("photoFeaturesSchema", () => {
  it("should read whether photo logging is on", () => {
    expect(photoFeaturesSchema.parse({ photo: true })).toEqual({ photo: true });
  });

  it("should refuse an extra key or a value that is not a boolean", () => {
    expect(photoFeaturesSchema.safeParse({ photo: true, other: 1 }).success).toBe(false);
    expect(photoFeaturesSchema.safeParse({ photo: "yes" }).success).toBe(false);
  });
});
