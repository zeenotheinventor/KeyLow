import { z } from "zod";

import {
  PHOTO_ITEM_NAME_MAX_CHARACTERS,
  PHOTO_MAX_ITEMS,
  PHOTO_MAX_ITEM_GRAMS,
  PHOTO_MAX_REQUEST_BYTES,
} from "./limits";
import { assistantNoticeSchema } from "../assistant/notice";
import { foodRowSchema } from "../schemas/food";

/*
 * What the app sends, what the model may answer and every typed result of `POST photo` (ADR 0006,
 * Amendment 9). Every object is strict, so a key nobody agreed to is refused. The model gives words and
 * grams only: no nutrient number comes from it.
 */

const BASE64_CHARACTERS = /^[A-Za-z0-9+/]*={0,2}$/;

/** `POST photo`: one JPEG as base64 and nothing else. */
export const photoReadRequestSchema = z.strictObject({
  image: z.string().max(PHOTO_MAX_REQUEST_BYTES).regex(BASE64_CHARACTERS),
});

export type PhotoReadRequest = z.infer<typeof photoReadRequestSchema>;

const gramsSchema = z.number().min(1).max(PHOTO_MAX_ITEM_GRAMS);

/**
 * What the model must answer, and the shape the server turns into the output format it sends. The reading
 * rules that are not a shape are in `readPhotoModelAnswer`.
 */
export const photoModelAnswerSchema = z.strictObject({
  image: z.enum(["food", "no_food", "unclear"]),
  items: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(PHOTO_ITEM_NAME_MAX_CHARACTERS),
        grams: gramsSchema,
      }),
    )
    .max(PHOTO_MAX_ITEMS),
});

export type PhotoModelAnswer = z.infer<typeof photoModelAnswerSchema>;

/**
 * The model's answer as it is read, or null when it does not fit `photoModelAnswerSchema`. A food answer
 * with no items is unclear, and a no food or unclear answer has no items, whatever it listed.
 */
export function readPhotoModelAnswer(raw: unknown): PhotoModelAnswer | null {
  const parsed = photoModelAnswerSchema.safeParse(raw);
  if (!parsed.success) {
    return null;
  }
  const { image, items } = parsed.data;
  if (image !== "food") {
    return { image, items: [] };
  }

  return items.length === 0 ? { image: "unclear", items } : parsed.data;
}

/** The part of a food row an amount is worked out from (`AmountFood`), with its id and name. */
const photoFoodSchema = foodRowSchema
  .pick({
    id: true,
    name: true,
    basis: true,
    density_g_per_ml: true,
    kcal: true,
    protein_g: true,
    fat_g: true,
    carbs_g: true,
    fibre_g: true,
    source: true,
    source_ref: true,
    food_group: true,
  })
  .strict();

/** The part of a portion an amount needs (`AmountPortion`): a count portion has neither grams nor millilitres. */
const photoPortionSchema = z.strictObject({
  id: z.guid(),
  label: z.string(),
  grams: z.number().positive().nullable(),
  ml: z.number().positive().nullable(),
});

const photoItemSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("matched"),
    words: z.string(),
    grams: gramsSchema,
    food: photoFoodSchema,
    portions: z.array(photoPortionSchema),
  }),
  z.strictObject({ status: z.literal("not_found"), words: z.string(), grams: gramsSchema }),
]);

export type PhotoReadItem = z.infer<typeof photoItemSchema>;
export type PhotoMatchedItem = Extract<PhotoReadItem, { status: "matched" }>;

const resultWithNoField = <Kind extends string>(kind: Kind) =>
  z.strictObject({ kind: z.literal(kind) });

/** One kind of result for every way a photo can end. Offline is the app's own and never comes from the server. */
export const photoReadResultSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("foods"),
    items: z.array(photoItemSchema).min(1).max(PHOTO_MAX_ITEMS),
  }),
  resultWithNoField("no_food"),
  resultWithNoField("unclear"),
  resultWithNoField("photo_off"),
  resultWithNoField("too_large"),
  resultWithNoField("not_a_photo"),
  resultWithNoField("refused"),
  resultWithNoField("timed_out"),
  resultWithNoField("failed"),
  z.strictObject({ kind: z.literal("notice"), notice: assistantNoticeSchema }),
]);

export type PhotoReadResult = z.infer<typeof photoReadResultSchema>;

/** `GET features`: whether photo logging is on for the app to show its camera button. */
export const photoFeaturesSchema = z.strictObject({ photo: z.boolean() });

export type PhotoFeatures = z.infer<typeof photoFeaturesSchema>;

/** What the app ends with: a server result, or offline or cancelled, which never come from the server. */
export type PhotoClientOutcome = PhotoReadResult | { kind: "offline" } | { kind: "cancelled" };
