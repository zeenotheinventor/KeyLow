/*
 * The figures of photo logging (ADR 0006, Amendment 9, "Limits"). Each has a test that names its value as a
 * literal, so changing one is a visible decision.
 */

/** Enough for a plate to read at about 1,200 image tokens. Larger costs more and reads no better at table distance. */
export const PHOTO_TARGET_LONG_EDGE_PX = 1_280;
/** The server's ceiling. Leaves room for an Android device whose nearest size is a little over the target. */
export const PHOTO_MAX_LONG_EDGE_PX = 1_600;
/** A 1,280 px plate at 0.7 is about 150 to 400 KB. */
export const PHOTO_JPEG_QUALITY = 0.7;
/** Decoded JPEG bytes. Several times the expected size, far under the model provider's per image limit. */
export const PHOTO_MAX_BYTES = 1_500_000;
/**
 * The longest base64 string of a photo within `PHOTO_MAX_BYTES`. The comparison of a string's length with it is
 * exact, with no decoding: the byte limit divides by 3, so 1,500,000 bytes is exactly 2,000,000 characters with
 * no padding, and one byte more is longer than that whether it is padded or not.
 */
export const PHOTO_MAX_BASE64_CHARACTERS = (PHOTO_MAX_BYTES / 3) * 4;
/** The base64 of `PHOTO_MAX_BYTES` plus the JSON envelope. */
export const PHOTO_MAX_REQUEST_BYTES = 2_100_000;
/** A plate with more is a buffet, and the plate sheet stops being readable. */
export const PHOTO_MAX_ITEMS = 12;
/** Grams for one food. The model answers in grams only, even for a drink or a soup. */
export const PHOTO_MAX_ITEM_GRAMS = 2_000;
/** Matches the longest search text of the food matcher. */
export const PHOTO_ITEM_NAME_MAX_CHARACTERS = 80;
/** The plate shows an estimate, not a weighing. */
export const PHOTO_GRAMS_STEP = 5;
/** Used only when the matched food is stored per 100 ml, to turn the model's grams into millilitres. */
export const PHOTO_LIQUID_GRAMS_PER_ML = 1;
/** The image call. */
export const PHOTO_READ_TIMEOUT_MS = 30_000;
/** The pick call that matches a food's words to the catalogue. */
export const PHOTO_PICK_TIMEOUT_MS = 10_000;
/** The whole route after the checks. It stays under the app's own bound on a function call, 60,000 ms. */
export const PHOTO_ROUTE_DEADLINE_MS = 45_000;
