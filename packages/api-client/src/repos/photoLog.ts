import { PHOTO_MAX_BYTES, photoFeaturesSchema, photoReadResultSchema } from "@keylow/core";
import { FunctionsFetchError, FunctionsHttpError } from "@supabase/supabase-js";

import type { Database } from "../database.types";
import type { PhotoFeatures, PhotoReadResult } from "@keylow/core";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * What `readPhoto` ends with. A server result as it came, `cancelled` when the caller's signal aborted, and
 * `unreachable` when the request got no answer at all (a dropped connection or the app's request timeout,
 * which cannot be told apart). The hook turns `unreachable` into `offline` or `timed_out`.
 */
export type PhotoReadOutcome = PhotoReadResult | { kind: "cancelled" } | { kind: "unreachable" };

const FAILED: PhotoReadOutcome = { kind: "failed" };
const CANCELLED: PhotoReadOutcome = { kind: "cancelled" };

const BASE64_BYTES_PER_FOUR_CHARACTERS = 3;
const BASE64_CHARACTERS_PER_GROUP = 4;

/** The bytes a base64 string decodes to, worked out from its length and padding without decoding it. */
function decodedByteLength(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return (
    Math.floor((base64.length * BASE64_BYTES_PER_FOUR_CHARACTERS) / BASE64_CHARACTERS_PER_GROUP) -
    padding
  );
}

/** What this file reads of the response of a refused call. React Native's `Response` is not `instanceof Response`, so it is recognised by what it can do. */
type RefusalResponse = { status: number; json: () => Promise<unknown> };

function isRefusalResponse(value: unknown): value is RefusalResponse {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof value.status === "number" &&
    "json" in value &&
    typeof value.json === "function"
  );
}

/**
 * Asks the `assistant` function's features route whether photo logging is on. A failed call, or an answer
 * that is not the features contract, throws an error that names the action and the HTTP status only.
 */
export async function getPhotoFeatures(
  client: SupabaseClient<Database>,
  signal?: AbortSignal,
): Promise<PhotoFeatures> {
  const response = await client.functions.invoke<unknown>("assistant/features", {
    method: "GET",
    ...(signal === undefined ? {} : { signal }),
  });
  const failure: unknown = response.error;

  if (failure instanceof FunctionsHttpError && isRefusalResponse(failure.context)) {
    throw new Error(
      `Could not check photo logging: the route answered ${String(failure.context.status)}`,
    );
  }
  if (failure) {
    throw new Error("Could not check photo logging");
  }

  const parsed = photoFeaturesSchema.safeParse(response.data);
  if (!parsed.success) {
    throw new Error("Could not check photo logging: the answer was not a feature list");
  }
  return parsed.data;
}

/** The result in a body, or `failed` when the body is not JSON or is not a result of the contract. */
async function resultOfBody(readBody: () => Promise<unknown>): Promise<PhotoReadOutcome> {
  try {
    const parsed = photoReadResultSchema.safeParse(await readBody());
    return parsed.success ? parsed.data : FAILED;
  } catch {
    return FAILED;
  }
}

/**
 * Sends one photo (a JPEG as base64) to the `assistant` function's photo route and ends with one outcome.
 * It never rejects, and the photo, the answer and its words are never logged or put in an error.
 * - A photo over `PHOTO_MAX_BYTES` once decoded is `too_large`, with no request.
 * - A signal that is aborted before, during or as the answer arrives gives `cancelled`, so a cancelled
 *   photo's answer never reaches a caller.
 * - A typed result is read from the body whatever the HTTP status, and a body that is not a result of the
 *   contract is `failed`.
 * - A request that got no answer is `unreachable`.
 */
export async function readPhoto(
  client: SupabaseClient<Database>,
  base64: string,
  signal?: AbortSignal,
): Promise<PhotoReadOutcome> {
  if (decodedByteLength(base64) > PHOTO_MAX_BYTES) {
    return { kind: "too_large" };
  }
  if (signal?.aborted) {
    return CANCELLED;
  }

  const response = await client.functions.invoke<unknown>("assistant/photo", {
    method: "POST",
    body: { image: base64 },
    ...(signal === undefined ? {} : { signal }),
  });

  if (signal?.aborted) {
    return CANCELLED;
  }
  const failure: unknown = response.error;
  if (failure instanceof FunctionsHttpError) {
    const refusal: unknown = failure.context;
    return resultOfBody(() =>
      isRefusalResponse(refusal) ? refusal.json() : Promise.reject(new Error("No body")),
    );
  }
  if (failure instanceof FunctionsFetchError) {
    return { kind: "unreachable" };
  }
  if (failure) {
    return FAILED;
  }

  return resultOfBody(() => Promise.resolve(response.data));
}
