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
  /** Called after each photo, with its file name and how the route answered. Nothing else of the photo. */
  onPhotoDone?: (progress: {
    file: string;
    resultKind: string;
    index: number;
    total: number;
  }) => void;
}>;

export type PhotoRunOutcome = Readonly<{
  runs: PhotoRun[];
  stoppedForBudget: boolean;
  skippedPhotos: number;
}>;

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
): Promise<{ run: PhotoRun; rows: readonly UsageRow[] }> {
  const startedAt = now();
  const answer = await session.postPhoto(image);
  const endedAt = now();

  const parsed = photoReadResultSchema.safeParse(answer);
  if (!parsed.success) {
    throw new Error(`The route's answer for ${photo.file} is not a photo result`);
  }
  const window = {
    from: new Date(startedAt - CLOCK_SKEW_MILLISECONDS),
    to: new Date(endedAt + CLOCK_SKEW_MILLISECONDS),
  };
  const rows = (await session.readUsage(window)).filter(({ id }) => !seenRows.has(id));
  rows.forEach(({ id }) => seenRows.add(id));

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

// The first row of a photo is its image call, which runs the model the function is set to. The pick call that
// follows always runs Haiku, so only the first row says which model the run is labelled with.
function assertModelOf(
  { photo, result }: PhotoRun,
  rows: readonly UsageRow[],
  expected: PhotoModel,
): void {
  if (result.kind === "photo_off" || result.kind === "notice") {
    throw new Error(
      `The route answered ${result.kind} for ${photo.file}, so no model ran. Check the photo switch and the eval user's access.`,
    );
  }
  const [imageCall] = rows;
  if (imageCall === undefined) {
    throw new Error(
      `There is no photo_read usage row for ${photo.file}, so the model of the run cannot be checked`,
    );
  }
  if (imageCall.model !== expected) {
    throw new Error(
      `The served function ran ${imageCall.model} but the run was told to expect ${expected}. Set ASSISTANT_PHOTO_MODEL for the function, or pass the model it runs.`,
    );
  }
}

/**
 * Posts each photo to the route in turn, as one eval user, and records the answer, the wall time and the
 * cost of its usage rows. It checks the model against the first photo's image call, and it stops before the
 * next photo once the summed cost passes the budget. The user is removed on every way out.
 */
export async function runPhotoEval({
  photos,
  prepare,
  openSession,
  model,
  budgetUsd,
  now,
  onPhotoDone,
}: PhotoRunnerOptions): Promise<PhotoRunOutcome> {
  const session = await openSession();
  const runs: PhotoRun[] = [];
  const seenRows = new Set<string>();
  let stoppedForBudget = false;

  try {
    for (const [position, photo] of photos.entries()) {
      const spentMicros = runs.reduce((total, { costUsdMicros }) => total + costUsdMicros, 0);
      if (spentMicros / MICROS_PER_USD > budgetUsd) {
        stoppedForBudget = true;
        break;
      }
      const { run, rows } = await postOnePhoto(session, photo, await prepare(photo), now, seenRows);
      if (position === 0) {
        assertModelOf(run, rows, model);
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
    await session.close().catch(() => undefined);
    throw error;
  }
  await session.close();

  return { runs, stoppedForBudget, skippedPhotos: photos.length - runs.length };
}
