import { photoReadResultSchema } from "@keylow/core";

import type { PhotoRun } from "./graders.ts";
import type { ManifestPhoto } from "./manifest.ts";
import type { PhotoModel } from "@keylow/core";

const MICROS_PER_USD = 1_000_000;

/** One `photo_read` row of `assistant_usage`: a model call of the route. */
export type UsageRow = Readonly<{ id: string; model: string; costUsdMicros: number }>;

/** The time of one request, so the rows it wrote can be found. Both are the harness's clock. */
export type TimeWindow = Readonly<{ from: Date; to: Date }>;

/** What a run talks to: the served route as the eval user, that user's own usage rows, and a way to remove the user. */
export type PhotoSession = Readonly<{
  /** Posts one base64 JPEG to `assistant/photo` and returns the JSON the route answered. Throws when the call fails. */
  postPhoto: (imageBase64: string) => Promise<unknown>;
  /** The `photo_read` rows the eval user has in or near the window, oldest first. */
  readUsage: (window: TimeWindow) => Promise<readonly UsageRow[]>;
  /** Removes the eval user. */
  close: () => Promise<void>;
}>;

export type PhotoRunnerOptions = Readonly<{
  photos: readonly ManifestPhoto[];
  /** The photo as the app sends it, base64. */
  prepare: (photo: ManifestPhoto) => Promise<string>;
  openSession: () => Promise<PhotoSession>;
  /** The model the served function is expected to run. */
  model: PhotoModel;
  budgetUsd: number;
  /** Milliseconds since the epoch. */
  now: () => number;
  /**
   * Waits for the given milliseconds. After a `timed_out` answer the route may still write its last usage row, so the
   * runner waits and reads again. Left out, it does not wait.
   */
  pause?: ((milliseconds: number) => Promise<void>) | undefined;
  /** Called after each photo, with its file name and how the route answered. Nothing else of the photo. */
  onPhotoDone?: (progress: {
    file: string;
    resultKind: string;
    index: number;
    total: number;
  }) => void;
}>;

/** Why a run ended before every photo was posted. A short phrase: never a food word or a byte of a file. */
export type PartialStop = Readonly<{ reason: string }>;

export type PhotoRunOutcome = Readonly<{
  runs: PhotoRun[];
  /** Set when the run ended early after at least one photo, so its figures are for the photos that ran. */
  partial: PartialStop | null;
  skippedPhotos: number;
  /** Photos with a usage row under a model that is neither the expected one nor the pick call's: a fallback served them. */
  fallbackPhotos: number;
  /** Set when removing the eval user failed, so it must be removed by hand. */
  userNotRemoved: boolean;
}>;

/** The route answered something other than 2xx. Its message is the status and nothing from the body. */
export class PhotoRouteError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`The photo route answered ${status}`);
    this.name = "PhotoRouteError";
    this.status = status;
  }
}

/** The session could not do what the run needs of it, such as sign in or read the usage rows. */
export class PhotoSessionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoSessionError";
  }
}

// Errors that stopped a run while the eval user stayed behind, kept by identity so the error itself is unchanged.
const errorsWithUserLeftBehind = new WeakSet();

/** Whether the run stopped with this error and could not remove the eval user either. */
export const wasUserLeftBehind = (error: unknown): boolean =>
  typeof error === "object" && error !== null && errorsWithUserLeftBehind.has(error);

// A fault of the harness or the stack, with the short reason a partial report carries.
class PhotoRunFault extends Error {
  readonly reason: string;

  constructor(reason: string, message: string) {
    super(message);
    this.name = "PhotoRunFault";
    this.reason = reason;
  }
}

// The one fault that is never partial: the report would carry the wrong model label.
class ModelMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelMismatchError";
  }
}

// The last usage row of a timed out photo can land after the response. This long is the bound on waiting for it.
const LATE_ROW_MILLISECONDS = 3_000;

const BUDGET_REASON = "the budget was reached";

// The route's own bound is 45 s and the app's is 60 s, so a photo cannot take longer than a minute.
// A row's time is the database's, which can differ from this machine's by a little, and a row is only ever
// counted once, so a wide window is safe.
const CLOCK_SKEW_MILLISECONDS = 10_000;

async function postOnePhoto(
  session: PhotoSession,
  photo: ManifestPhoto,
  image: string,
  now: () => number,
  seenRows: Set<string>,
  pause: ((milliseconds: number) => Promise<void>) | undefined,
): Promise<{ run: PhotoRun; rows: readonly UsageRow[] }> {
  const startedAt = now();
  const answer = await session.postPhoto(image);
  const endedAt = now();

  const parsed = photoReadResultSchema.safeParse(answer);
  if (!parsed.success) {
    throw new PhotoRunFault(
      "an answer that is not a photo result",
      `The route's answer for ${photo.file} is not a photo result`,
    );
  }
  const window = {
    from: new Date(startedAt - CLOCK_SKEW_MILLISECONDS),
    to: new Date(endedAt + CLOCK_SKEW_MILLISECONDS),
  };
  const readNewRows = async (to: Date) =>
    (await session.readUsage({ ...window, to })).filter(({ id }) => !seenRows.has(id));
  let rows = await readNewRows(window.to);
  rows.forEach(({ id }) => seenRows.add(id));
  if (parsed.data.kind === "timed_out" && pause !== undefined) {
    // The late row belongs to this photo, so it is read now and not left for the next photo to pick up.
    await pause(LATE_ROW_MILLISECONDS);
    const late = await readNewRows(new Date(now() + CLOCK_SKEW_MILLISECONDS));
    late.forEach(({ id }) => seenRows.add(id));
    rows = [...rows, ...late];
  }

  return {
    rows,
    run: {
      photo,
      result: parsed.data,
      wallMilliseconds: endedAt - startedAt,
      costUsdMicros: rows.reduce((total, { costUsdMicros }) => total + costUsdMicros, 0),
    },
  };
}

// The route's own pick call always runs Haiku. A Haiku run has Haiku on every row. Any other run has at least one
// row on its model, and which row comes first is never relied on, because rows can share a timestamp.
const PICK_CALL_MODEL: PhotoModel = "claude-haiku-5-5";

// A route answer that the harness or the stack caused. It says nothing about the model, so it is never scored.
function faultReasonOf({ result }: PhotoRun): string | undefined {
  switch (result.kind) {
    case "notice":
      return `the route answered notice ${result.notice.code}`;
    case "photo_off":
    case "too_large":
    case "not_a_photo":
      return `the route answered ${result.kind}`;
    default:
      return undefined;
  }
}

// These answers can come before any model call, so they may leave no usage row.
const MAY_LEAVE_NO_ROW = new Set(["refused", "timed_out", "failed"]);

// What a later photo of a run may show. Photo one must show the expected model, which proves what the function runs.
// After that, a photo with a non-Haiku row under another model is a fallback, and one with only Haiku rows means the
// function's model changed, which is a mismatch. A Haiku run is strict on every photo.
function checkPhoto(
  run: PhotoRun,
  rows: readonly UsageRow[],
  expected: PhotoModel,
  isFirst: boolean,
): boolean {
  const { photo, result } = run;
  const faultReason = faultReasonOf(run);
  if (faultReason !== undefined) {
    throw new PhotoRunFault(
      faultReason,
      `The route answered ${result.kind} for ${photo.file}, so no model ran. Check the photo switch and the eval user's access.`,
    );
  }
  if (rows.length === 0) {
    if (!isFirst && MAY_LEAVE_NO_ROW.has(result.kind)) {
      return false;
    }
    throw new PhotoRunFault(
      "no usage row",
      `There is no photo_read usage row for ${photo.file}, so the model of the run cannot be checked`,
    );
  }
  const hasExpected = rows.some(({ model }) => model === expected);
  const hasFallback = rows.some(({ model }) => model !== expected && model !== PICK_CALL_MODEL);
  const ranExpected =
    expected === PICK_CALL_MODEL
      ? rows.every(({ model }) => model === expected)
      : hasExpected || (!isFirst && hasFallback);
  if (!ranExpected) {
    const ran = [...new Set(rows.map(({ model }) => model))].join(", ");
    throw new ModelMismatchError(
      `The served function ran ${ran} but the run was told to expect ${expected}. Set ASSISTANT_PHOTO_MODEL for the function, or pass the model it runs.`,
    );
  }

  return expected !== PICK_CALL_MODEL && hasFallback;
}

const reasonOf = (error: unknown): string => {
  if (error instanceof PhotoRunFault) {
    return error.reason;
  }
  if (error instanceof PhotoRouteError) {
    return `the route answered ${error.status}`;
  }

  return error instanceof Error ? error.name : "unknown error";
};

/**
 * Posts each photo to the route in turn, as one eval user, and records the answer, the wall time and the
 * cost of its usage rows. It checks the model against the usage rows of every photo. A fault on the first
 * photo, or a model that differs at any point, throws and gives no result. Any other fault or throw after a
 * photo was completed, and the budget (it stops before the next photo once the summed cost passes it), end
 * the run as partial with the photos done. The user is removed on every way out.
 */
export async function runPhotoEval({
  photos,
  prepare,
  openSession,
  model,
  budgetUsd,
  now,
  pause,
  onPhotoDone,
}: PhotoRunnerOptions): Promise<PhotoRunOutcome> {
  const session = await openSession();
  const runs: PhotoRun[] = [];
  const seenRows = new Set<string>();
  let partial: PartialStop | null = null;
  let fallbackPhotos = 0;

  try {
    for (const [position, photo] of photos.entries()) {
      const spentMicros = runs.reduce((total, { costUsdMicros }) => total + costUsdMicros, 0);
      if (spentMicros / MICROS_PER_USD > budgetUsd) {
        partial = { reason: BUDGET_REASON };
        break;
      }
      let run: PhotoRun;
      try {
        const posted = await postOnePhoto(
          session,
          photo,
          await prepare(photo),
          now,
          seenRows,
          pause,
        );
        if (checkPhoto(posted.run, posted.rows, model, position === 0)) {
          fallbackPhotos += 1;
        }
        run = posted.run;
      } catch (error) {
        if (runs.length === 0 || error instanceof ModelMismatchError) {
          throw error;
        }
        partial = { reason: reasonOf(error) };
        break;
      }
      runs.push(run);
      onPhotoDone?.({
        file: photo.file,
        resultKind: run.result.kind,
        index: position + 1,
        total: photos.length,
      });
    }
  } catch (error) {
    // Removing the user is attempted first, and the error that stopped the run is the one thrown.
    const removed = await session.close().then(
      () => true,
      () => false,
    );
    if (!removed && typeof error === "object" && error !== null) {
      errorsWithUserLeftBehind.add(error);
    }
    throw error;
  }
  // A user that cannot be removed must not cost the photos already paid for, so it is a flag and not a throw.
  const userNotRemoved = await session.close().then(
    () => false,
    () => true,
  );

  return {
    runs,
    partial,
    skippedPhotos: photos.length - runs.length,
    fallbackPhotos,
    userNotRemoved,
  };
}
