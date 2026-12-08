// Reading a meal photo (ADR 0006, Amendment 9): the request is checked before any turn is used, then one
// image call names the foods and estimates grams, and the food choice of the recipe import matches each name to
// a catalogue food. The server computes no nutrient value: it passes on the food row and the model's grams, and
// the app builds the plate items in core.
//
// Things to know when changing this file:
// - The photo is never stored and never logged. Nothing here writes the image, a food word or a reply to a log
//   line or a report. A reported error is the SDK's or the database's, and the reporter drops its message.
// - `preparePhoto` runs before the daily turn is consumed, so a request it refuses costs nothing. The body is
//   read up to the request limit and no further, and the size is checked before the schema, because the schema
//   would call an over-size string an invalid request.
// - `createPhotoReader` runs after the turn is consumed. Everything in it runs under one deadline. Past it the
//   answer is `timed_out`, and what is still running ends on its own with nobody to tell.
// - A read the phone cancelled stops (ADR 0006, Amendment 11). The request's signal is checked before each step
//   and after each one that can take time, and once it has fired nothing further is done: no search, no pick, no
//   food reads. A stopped read is not an error. It is not reported, and it logs one line with no data. Its result
//   is `failed`, which the route never refunds, because the route reads the same signal after the read and a
//   signal that has fired stays fired.
// - An item with no candidates is never offered to the pick. A pick that fails, and a pick that is none, leave
//   the item `not_found`, and a food is never guessed.
import {
  PHOTO_MAX_BYTES,
  PHOTO_MAX_LONG_EDGE_PX,
  PHOTO_MAX_REQUEST_BYTES,
  PHOTO_PICK_TIMEOUT_MS,
  PHOTO_READ_TIMEOUT_MS,
  base64ToBytes,
  bytesToBase64,
  importCandidate,
  photoEffortOf,
  photoModelAnswerSchema,
  photoModelOf,
  photoReadRequestSchema,
  photoReadResultSchema,
  readJpeg,
  readPhotoModelAnswer,
  stripJpegMetadata,
} from "../core.ts";
import { logLine } from "../log.ts";
import { PHOTO_READ_SYSTEM_PROMPT, PHOTO_READ_USER_TEXT } from "./photoPrompt.ts";
import { BudgetExceeded, deadlineOf } from "./tools/deadline.ts";

import type { PhotoReadItem, PhotoReadResult } from "../core.ts";
import type { ReportError } from "../report.ts";
import type { GenerationServices } from "./generate.ts";
import type { RecipeImportServices } from "./recipeParse.ts";
import type { FoodAndPortions } from "./tools/foodMatching.ts";

export type PhotoRefusal = "invalid_request" | "too_large" | "not_a_photo";

export type PreparedPhoto = { ok: true; image: string } | { ok: false; kind: PhotoRefusal };

// The body, or null when it is longer than `maxBytes`. It is read a chunk at a time and cancelled as soon as it
// is over, so a body of any length costs no more than the limit.
async function readBodyUpTo(request: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length")) > maxBytes) {
    return null;
  }
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (reader !== undefined) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.length;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

function jsonOf(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/**
 * The photo as it will be sent: the request's JPEG with its metadata stripped, as base64. The order is the
 * ADR's: the size of the body, the shape of the body, the bytes (`not_a_photo` when they are not base64 or not a
 * JPEG), then the size of the picture. `strip` is the core function, and a test replaces it.
 */
export async function preparePhoto(
  request: Request,
  { strip = stripJpegMetadata }: { strip?: (bytes: Uint8Array) => Uint8Array | null } = {},
): Promise<PreparedPhoto> {
  const body = await readBodyUpTo(request, PHOTO_MAX_REQUEST_BYTES);
  if (body === null) {
    return { ok: false, kind: "too_large" };
  }
  const parsed = photoReadRequestSchema.safeParse(jsonOf(body));
  if (!parsed.success) {
    return { ok: false, kind: "invalid_request" };
  }
  const bytes = base64ToBytes(parsed.data.image);
  if (bytes === null) {
    return { ok: false, kind: "not_a_photo" };
  }
  if (bytes.length > PHOTO_MAX_BYTES) {
    return { ok: false, kind: "too_large" };
  }
  const reading = readJpeg(bytes);
  if (!reading.ok) {
    return { ok: false, kind: "not_a_photo" };
  }
  if (Math.max(reading.width, reading.height) > PHOTO_MAX_LONG_EDGE_PX) {
    return { ok: false, kind: "too_large" };
  }
  // Null is a file with no scan or no end of image, which `readJpeg` alone accepts: it is refused here, before a
  // turn is spent.
  const stripped = strip(bytes);
  if (stripped === null) {
    return { ok: false, kind: "not_a_photo" };
  }
  // The stripped file must read the same size.
  const again = readJpeg(stripped);
  if (!again.ok || again.width !== reading.width || again.height !== reading.height) {
    return { ok: false, kind: "not_a_photo" };
  }
  return { ok: true, image: bytesToBase64(stripped) };
}

/** What a food search hit needs to be offered to the pick call. The food search's rows are these and more. */
export type PhotoCandidate = { id: string; name: string; brand: string | null; source: string };

export type PhotoReaderDependencies = {
  readEnv(name: string): string | undefined;
  generate: GenerationServices["generate"];
  pickFoods: RecipeImportServices["pickFoods"];
  /** The foods to offer for each food word, searched under the caller's JWT. */
  candidatesOf(words: readonly string[]): Promise<PhotoCandidate[][]>;
  /** A food and its portions, or null when it is gone. */
  readFood(foodId: string): Promise<FoodAndPortions | null>;
  report: ReportError;
  /** The whole of the read, counted from its start. */
  deadlineMilliseconds: number;
};

export type PhotoReadInput = {
  userId: string;
  turnId: string;
  image: string;
  /** Fires when the phone cancels the request. Nothing else about the request reaches the reader. */
  signal?: AbortSignal;
};

type PhotoAnswerItem = { name: string; grams: number };

// The part of the food row and its portions that the contract holds. No value is worked out here.
function matchedItem(item: PhotoAnswerItem, found: FoodAndPortions): PhotoReadItem {
  const { food, portions } = found;
  return {
    status: "matched",
    words: item.name,
    grams: item.grams,
    food: {
      id: food.id,
      name: food.name,
      basis: food.basis,
      density_g_per_ml: food.density_g_per_ml,
      kcal: food.kcal,
      protein_g: food.protein_g,
      fat_g: food.fat_g,
      carbs_g: food.carbs_g,
      fibre_g: food.fibre_g,
      source: food.source,
      source_ref: food.source_ref,
      food_group: food.food_group,
    },
    portions: portions.map(({ id, label, grams, ml }) => ({ id, label, grams, ml })),
  };
}

// Thrown to leave the read the moment the phone's signal is seen to have fired. It is caught in one place.
class ReadStopped extends Error {}

function stopIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted === true) {
    throw new ReadStopped();
  }
}

export function createPhotoReader(
  dependencies: PhotoReaderDependencies,
): (input: PhotoReadInput) => Promise<PhotoReadResult> {
  const { readEnv, generate, pickFoods, candidatesOf, readFood, report } = dependencies;

  // The id of the food chosen for each item, or null. A pick that fails leaves every item without one.
  async function chosenFoodIds(
    { userId, turnId, signal }: PhotoReadInput,
    items: readonly PhotoAnswerItem[],
  ): Promise<(string | null)[]> {
    const chosen: (string | null)[] = items.map(() => null);
    stopIfCancelled(signal);
    const candidates = await candidatesOf(items.map((item) => item.name));
    stopIfCancelled(signal);
    const offered = items.flatMap((item, index) => {
      const found = candidates[index] ?? [];
      return found.length === 0 ? [] : [{ index, item, found }];
    });
    if (offered.length === 0) {
      return chosen;
    }
    const picked = await pickFoods(
      offered.map(({ item, found }) => ({
        line: item.name,
        foodWord: item.name,
        candidates: found.map(importCandidate),
      })),
      {
        userId,
        turnId,
        timeoutMilliseconds: PHOTO_PICK_TIMEOUT_MS,
        ...(signal === undefined ? {} : { signal }),
      },
    );
    // Before the failure is logged: a pick the phone ended is not a failed pick.
    stopIfCancelled(signal);
    if (!picked.ok) {
      logLine("warn", "photo food pick failed", { code: picked.code });
      return chosen;
    }
    offered.forEach(({ index, found }, offeredIndex) => {
      const position = picked.picks[offeredIndex]?.position ?? null;
      chosen[index] = position === null ? null : (found[position]?.id ?? null);
    });
    return chosen;
  }

  async function readAndMatch(input: PhotoReadInput): Promise<PhotoReadResult> {
    stopIfCancelled(input.signal);
    const outcome = await generate({
      route: "photo_read",
      userId: input.userId,
      turnId: input.turnId,
      system: PHOTO_READ_SYSTEM_PROMPT,
      userContent: PHOTO_READ_USER_TEXT,
      images: [input.image],
      format: photoModelAnswerSchema,
      read: readPhotoModelAnswer,
      timeoutMilliseconds: PHOTO_READ_TIMEOUT_MS,
      model: photoModelOf(readEnv("ASSISTANT_PHOTO_MODEL")),
      effort: photoEffortOf(readEnv("ASSISTANT_PHOTO_EFFORT")),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    // Before the outcome is read: a call the phone ended comes back as a failure that is not one.
    stopIfCancelled(input.signal);
    if (!outcome.ok) {
      const kinds = {
        generation_refused: "refused",
        generation_timeout: "timed_out",
        generation_failed: "failed",
      } as const;
      return { kind: kinds[outcome.code] };
    }
    const { image, items } = outcome.value;
    if (image !== "food") {
      return { kind: image };
    }
    const foodIds = await chosenFoodIds(input, items);
    stopIfCancelled(input.signal);
    // A food that cannot be read is not found, as one that is gone is, and the other items keep their matches. The
    // failure is neither reported nor logged beyond a code, because its message could quote the row.
    const found = await Promise.all(
      foodIds.map((foodId) =>
        foodId === null
          ? null
          : readFood(foodId).catch(() => {
              logLine("warn", "photo food read failed", { code: "food_read_failed" });
              return null;
            }),
      ),
    );
    const checked = photoReadResultSchema.safeParse({
      kind: "foods",
      items: items.map((item, index): PhotoReadItem => {
        const food = found[index];
        return food === null || food === undefined
          ? { status: "not_found", words: item.name, grams: item.grams }
          : matchedItem(item, food);
      }),
    });
    return checked.success ? checked.data : { kind: "failed" };
  }

  return async (input) => {
    const { within } = deadlineOf(dependencies.deadlineMilliseconds);
    try {
      return await within(readAndMatch(input));
    } catch (caught) {
      // Whatever ended the read, a phone that has gone makes it a stop and nothing to report.
      if (caught instanceof ReadStopped || input.signal?.aborted === true) {
        logLine("info", "photo read stopped, the client went away");
        return { kind: "failed" };
      }
      if (caught instanceof BudgetExceeded) {
        return { kind: "timed_out" };
      }
      report("assistant", "internal_error", caught);
      return { kind: "failed" };
    }
  };
}
