import { describe, expect, it, vi } from "vitest";

import { runPhotoEval } from "../../src/photoEval/runner.ts";

import type { ManifestPhoto } from "../../src/photoEval/manifest.ts";
import type { PhotoSession, UsageRow } from "../../src/photoEval/runner.ts";
import type { PhotoReadResult } from "@keylow/core";

const photos: ManifestPhoto[] = ["a", "b", "c"].map((letter) => ({
  file: `photos/${letter}.jpg`,
  kind: "food",
  items: [{ name: "Test rice", aliases: [], grams: 100, visible: true }],
}));

let rowCount = 0;
const row = (model: string, costUsdMicros: number): UsageRow => {
  rowCount += 1;
  return { id: `row-${rowCount}`, model, costUsdMicros };
};

/** The two calls of one photo: the image call on the given model, then the pick call on Haiku. */
const twoCalls = (model: string, imageCost: number, pickCost: number): UsageRow[] => [
  row(model, imageCost),
  row("claude-haiku-5-5", pickCost),
];

const foodsAnswer: PhotoReadResult = {
  kind: "foods",
  items: [{ status: "not_found", words: "test rice", grams: 100 }],
};

/** A fake route and fake usage rows. Each post answers the next canned result and writes the next rows. */
function fakeSession({
  answers = [foodsAnswer],
  rowsOfPhoto,
  postFails,
}: {
  answers?: unknown[];
  rowsOfPhoto: UsageRow[][];
  postFails?: number;
}) {
  let posted = 0;
  let visible: UsageRow[] = [];
  const close = vi.fn(() => Promise.resolve());
  const postPhoto = vi.fn((_image: string): Promise<unknown> => {
    const index = posted;
    posted += 1;
    if (postFails === index) {
      return Promise.reject(new Error("The route did not answer"));
    }
    visible = [...visible, ...(rowsOfPhoto[index] ?? [])];
    return Promise.resolve(answers[index] ?? answers[answers.length - 1]);
  });
  const readUsage = vi.fn(() => Promise.resolve(visible));
  const session: PhotoSession = { postPhoto, readUsage, close };
  return { session, postPhoto, readUsage, close };
}

let clock = 0;
const options = (
  session: PhotoSession,
  overrides: Partial<Parameters<typeof runPhotoEval>[0]> = {},
) => ({
  photos,
  prepare: (photo: ManifestPhoto) => Promise.resolve(`image-of-${photo.file}`),
  openSession: () => Promise.resolve(session),
  model: "claude-opus-5-5" as const,
  budgetUsd: 3,
  now: () => {
    clock += 500;
    return clock;
  },
  ...overrides,
});

describe("runPhotoEval", () => {
  it("should post each prepared photo in turn and record its answer, wall time and cost", async () => {
    const { session, postPhoto } = fakeSession({
      rowsOfPhoto: [
        twoCalls("claude-opus-5-5", 20_000, 1_000),
        twoCalls("claude-opus-5-5", 30_000, 2_000),
        twoCalls("claude-opus-5-5", 10_000, 1_000),
      ],
    });

    const outcome = await runPhotoEval(options(session));

    expect(postPhoto.mock.calls.map(([image]) => image)).toStrictEqual([
      "image-of-photos/a.jpg",
      "image-of-photos/b.jpg",
      "image-of-photos/c.jpg",
    ]);
    expect(outcome.runs.map(({ costUsdMicros }) => costUsdMicros)).toStrictEqual([
      21_000, 32_000, 11_000,
    ]);
    expect(outcome.runs.map(({ wallMilliseconds }) => wallMilliseconds)).toStrictEqual([
      500, 500, 500,
    ]);
    expect(outcome.runs[0]?.result).toStrictEqual(foodsAnswer);
    expect(outcome.stoppedForBudget).toBe(false);
  });

  it("should not count a row it has already counted for the next photo", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [
        twoCalls("claude-opus-5-5", 5_000, 0),
        twoCalls("claude-opus-5-5", 7_000, 0),
        [],
      ],
    });

    const outcome = await runPhotoEval(options(session, { photos: photos.slice(0, 2) }));

    expect(outcome.runs.map(({ costUsdMicros }) => costUsdMicros)).toStrictEqual([5_000, 7_000]);
  });

  it("should stop before the next photo once the summed cost passes the budget", async () => {
    // The budget is USD 0.05. The first photo costs 0.03 and the second 0.03, so the third is never posted.
    const { session, postPhoto, close } = fakeSession({
      rowsOfPhoto: [
        twoCalls("claude-opus-5-5", 30_000, 0),
        twoCalls("claude-opus-5-5", 30_000, 0),
        twoCalls("claude-opus-5-5", 30_000, 0),
      ],
    });

    const outcome = await runPhotoEval(options(session, { budgetUsd: 0.05 }));

    expect(postPhoto).toHaveBeenCalledTimes(2);
    expect(outcome.runs).toHaveLength(2);
    expect(outcome.stoppedForBudget).toBe(true);
    expect(outcome.skippedPhotos).toBe(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should post the photo that lands exactly on the budget and stop after it", async () => {
    const { session, postPhoto } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 50_000, 0), twoCalls("claude-opus-5-5", 1, 0)],
    });

    await runPhotoEval(options(session, { budgetUsd: 0.05 }));

    expect(postPhoto).toHaveBeenCalledTimes(2);
  });

  it("should remove the user when a call throws, and throw the call's error", async () => {
    const { session, close } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1), []],
      postFails: 1,
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow("The route did not answer");

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should remove the user when the photo cannot be prepared", async () => {
    const { session, close } = fakeSession({ rowsOfPhoto: [] });

    await expect(
      runPhotoEval(options(session, { prepare: () => Promise.reject(new Error("no picture")) })),
    ).rejects.toThrow("no picture");

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should stop with an error naming both models when the image call ran another model", async () => {
    const { session, postPhoto, close } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-haiku-5-5", 1_000, 1_000)],
    });

    const run = runPhotoEval(options(session, { model: "claude-opus-5-5" }));

    await expect(run).rejects.toThrow(/claude-haiku-5-5/);
    await expect(run).rejects.toThrow(/claude-opus-5-5/);
    expect(postPhoto).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should check the model of the image call, which is the first row, and not the pick call", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1_000, 1_000)],
    });

    // The pick call is on Haiku and is not a mismatch for an Opus run.
    await expect(
      runPhotoEval(options(session, { photos: photos.slice(0, 1) })),
    ).resolves.toBeDefined();
  });

  it("should stop when the route says the feature is off, because no model was run to check", async () => {
    const { session, close } = fakeSession({ answers: [{ kind: "photo_off" }], rowsOfPhoto: [[]] });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/photo_off/);

    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should stop when the first photo left no usage row to check the model by", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [[]] });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/usage row/);
  });

  it("should stop with the file name when the route answers something that is not a photo result", async () => {
    const { session } = fakeSession({
      answers: [{ kind: "surprise" }],
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1)],
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow("photos/a.jpg");
  });

  it("should tell its progress by file name only", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1), twoCalls("claude-opus-5-5", 1, 1)],
    });
    const onPhotoDone = vi.fn();

    await runPhotoEval(options(session, { photos: photos.slice(0, 2), onPhotoDone }));

    expect(onPhotoDone.mock.calls).toStrictEqual([
      [{ file: "photos/a.jpg", resultKind: "foods", index: 1, total: 2 }],
      [{ file: "photos/b.jpg", resultKind: "foods", index: 2, total: 2 }],
    ]);
  });
});
