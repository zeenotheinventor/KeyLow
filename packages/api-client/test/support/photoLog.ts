import { FUNCTIONS_URL } from "./assistantStream";

import type { PhotoReadResult } from "@keylow/core";

export const PHOTO_URL = `${FUNCTIONS_URL}/assistant/photo`;
export const PHOTO_FEATURES_URL = `${FUNCTIONS_URL}/assistant/features`;

/** A short made-up string. It is not a picture. */
export const TEST_PHOTO = "dGVzdC1waG90bw==";
export const OTHER_TEST_PHOTO = "b3RoZXItcGhvdG8=";

const BYTES_PER_GROUP = 3;
const CHARACTERS_PER_GROUP = 4;
const PADDING_BY_REMAINDER = ["", "==", "="] as const;

/** Padded base64 that decodes to exactly `byteCount` bytes. Every byte is zero, so it is not a picture either. */
export function base64OfSize(byteCount: number): string {
  const wholeGroups = Math.floor(byteCount / BYTES_PER_GROUP);
  const remainder = byteCount % BYTES_PER_GROUP;
  const lastGroup = remainder === 0 ? "" : "A".repeat(remainder + 1);
  const padding = PADDING_BY_REMAINDER[remainder] ?? "";

  return `${"A".repeat(wholeGroups * CHARACTERS_PER_GROUP)}${lastGroup}${padding}`;
}

const testRice = {
  id: "00000000-0000-4000-8000-0000000000b1",
  name: "Test rice",
  basis: "per_100g",
  density_g_per_ml: null,
  kcal: 100,
  protein_g: 10,
  carbs_g: 20,
  fat_g: 5,
  fibre_g: null,
  source: "user",
  source_ref: null,
  food_group: null,
} as const;

/** One result of every kind the server can answer with. */
export const serverResults: PhotoReadResult[] = [
  {
    kind: "foods",
    items: [
      {
        status: "matched",
        words: "Test rice",
        grams: 150,
        food: testRice,
        portions: [
          { id: "00000000-0000-4000-8000-0000000000c1", label: "1 cup", grams: 150, ml: null },
        ],
      },
      { status: "not_found", words: "Test sauce", grams: 30 },
    ],
  },
  { kind: "no_food" },
  { kind: "unclear" },
  { kind: "photo_off" },
  { kind: "too_large" },
  { kind: "not_a_photo" },
  { kind: "refused" },
  { kind: "timed_out" },
  { kind: "failed" },
  { kind: "notice", notice: { code: "consent_needed" } },
  { kind: "notice", notice: { code: "day_limit", resetsAt: "2026-12-08T00:00:00Z" } },
];

/** A promise and the two ways to settle it, for a test that decides when a request is answered. */
export function deferred<Value>() {
  let resolve: (value: Value) => void = () => undefined;
  const promise = new Promise<Value>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
}
