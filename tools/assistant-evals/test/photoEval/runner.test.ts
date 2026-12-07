import { describe, expect, it, vi } from "vitest";

import {
  PhotoRouteError,
  PhotoSessionError,
  runPhotoEval,
  wasUserLeftBehind,
} from "../../src/photoEval/runner.ts";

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
    expect(outcome.partial).toBeNull();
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
    expect(outcome.partial).toStrictEqual({ reason: "the budget was reached" });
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

  it("should remove the user when the first call throws, and throw the call's error", async () => {
    const { session, close } = fakeSession({ rowsOfPhoto: [[]], postFails: 0 });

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

  it("should not count the pick call, which runs Haiku, as a mismatch for an Opus run", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1_000, 1_000)],
    });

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

const pickFirst = (model: string): UsageRow[] => [
  row("claude-haiku-5-5", 1_000),
  row(model, 20_000),
];

describe("the model check does not depend on the order of the rows", () => {
  it("should pass an Opus run whose Haiku pick row comes first", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [pickFirst("claude-opus-5-5")] });

    const outcome = await runPhotoEval(options(session, { photos: photos.slice(0, 1) }));

    expect(outcome.runs).toHaveLength(1);
  });

  it("should stop an Opus run whose rows are all Haiku, however they are ordered", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [[row("claude-haiku-5-5", 1), row("claude-haiku-5-5", 1)]],
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/claude-opus-5-5/);
  });

  it("should stop a Haiku run when any row is Opus, even with the Haiku row first", async () => {
    const { session, close } = fakeSession({ rowsOfPhoto: [pickFirst("claude-opus-5-5")] });

    const run = runPhotoEval(options(session, { model: "claude-haiku-5-5" }));

    await expect(run).rejects.toThrow(/claude-opus-5-5/);
    await expect(run).rejects.toThrow(/claude-haiku-5-5/);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should pass a Haiku run whose every row is Haiku", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [[row("claude-haiku-5-5", 1), row("claude-haiku-5-5", 1)]],
    });

    const outcome = await runPhotoEval(
      options(session, { photos: photos.slice(0, 1), model: "claude-haiku-5-5" }),
    );

    expect(outcome.runs).toHaveLength(1);
  });

  it("should stop on a model mismatch at any photo, and write no partial result", async () => {
    const { session, close } = fakeSession({
      rowsOfPhoto: [
        twoCalls("claude-opus-5-5", 1, 1),
        twoCalls("claude-haiku-5-5", 1, 1),
        twoCalls("claude-opus-5-5", 1, 1),
      ],
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/claude-haiku-5-5/);

    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe("a fault of the harness part way through the run", () => {
  const goodRows = () => twoCalls("claude-opus-5-5", 10_000, 1_000);
  const faultAnswers: [string, unknown, string][] = [
    [
      "notice",
      { kind: "notice", notice: { code: "resting", resumesOn: "2026-12-31" } },
      "notice resting",
    ],
    [
      "day limit notice",
      { kind: "notice", notice: { code: "day_limit", resetsAt: "2026-12-08T00:00:00Z" } },
      "notice day_limit",
    ],
    ["photo_off", { kind: "photo_off" }, "photo_off"],
    ["too_large", { kind: "too_large" }, "too_large"],
    ["not_a_photo", { kind: "not_a_photo" }, "not_a_photo"],
  ];

  it.each(faultAnswers)(
    "should end the run as partial, not score the photo, when the route answers %s",
    async (_name, answer, reason) => {
      const { session, close } = fakeSession({
        answers: [foodsAnswer, answer],
        rowsOfPhoto: [goodRows(), [], goodRows()],
      });

      const outcome = await runPhotoEval(options(session));

      expect(outcome.runs).toHaveLength(1);
      expect(outcome.partial?.reason).toContain(reason);
      expect(outcome.skippedPhotos).toBe(2);
      expect(close).toHaveBeenCalledTimes(1);
    },
  );

  it.each(["refused", "timed_out", "failed", "no_food", "unclear"])(
    "should score a %s answer from a later photo, because it is the model's answer",
    async (kind) => {
      const { session } = fakeSession({
        answers: [foodsAnswer, { kind }],
        rowsOfPhoto: [goodRows(), goodRows(), goodRows()],
      });

      const outcome = await runPhotoEval(options(session));

      expect(outcome.runs.map(({ result }) => result.kind)).toStrictEqual(["foods", kind, kind]);
      expect(outcome.partial).toBeNull();
    },
  );

  it("should score a failed answer that left no usage row, at a later photo", async () => {
    const { session } = fakeSession({
      answers: [foodsAnswer, { kind: "failed" }],
      rowsOfPhoto: [goodRows(), [], []],
    });

    const outcome = await runPhotoEval(options(session));

    expect(outcome.runs).toHaveLength(3);
    expect(outcome.runs[1]?.costUsdMicros).toBe(0);
  });

  it("should end the run as partial when a later photo that was answered left no usage row", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows(), []] });

    const outcome = await runPhotoEval(options(session));

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial?.reason).toBe("no usage row");
  });

  it("should still stop the whole run when the first photo is a fault", async () => {
    const { session } = fakeSession({ answers: [{ kind: "too_large" }], rowsOfPhoto: [[]] });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/too_large/);
  });
});

// The session with its first post answered as before and every later post rejected with the error.
const failsAfterTheFirst = (session: PhotoSession, error: Error): PhotoSession => {
  let posted = 0;

  return {
    ...session,
    postPhoto: (image) => {
      posted += 1;
      return posted === 1 ? session.postPhoto(image) : Promise.reject(error);
    },
  };
};

describe("a throw after a photo was completed", () => {
  const goodRows = () => twoCalls("claude-opus-5-5", 10_000, 1_000);

  it("should end the run as partial with the error class when a call throws", async () => {
    const { session, close } = fakeSession({ rowsOfPhoto: [goodRows(), []], postFails: 1 });

    const outcome = await runPhotoEval(options(session));

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial).toStrictEqual({ reason: "Error" });
    expect(outcome.skippedPhotos).toBe(2);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("should name an abort by its class and never by its message", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows()] });

    const outcome = await runPhotoEval(
      options(failsAfterTheFirst(session, new DOMException("secret food words", "TimeoutError"))),
    );

    expect(outcome.partial).toStrictEqual({ reason: "TimeoutError" });
  });

  it("should name a non-2xx answer by its status", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows()] });

    const outcome = await runPhotoEval(
      options(failsAfterTheFirst(session, new PhotoRouteError(502))),
    );

    expect(outcome.partial).toStrictEqual({ reason: "the route answered 502" });
  });

  it("should end the run as partial when a later answer is not a photo result", async () => {
    const { session } = fakeSession({
      answers: [foodsAnswer, { kind: "surprise" }],
      rowsOfPhoto: [goodRows(), goodRows()],
    });

    const outcome = await runPhotoEval(options(session));

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial).toStrictEqual({ reason: "an answer that is not a photo result" });
  });

  it("should end the run as partial when a later photo cannot be prepared", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows()] });
    const prepare = vi
      .fn<(photo: ManifestPhoto) => Promise<string>>()
      .mockResolvedValueOnce("first")
      .mockRejectedValueOnce(new Error("The photo is gone"));

    const outcome = await runPhotoEval(options(session, { prepare }));

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial).toStrictEqual({ reason: "Error" });
  });
});

describe("rows that do not follow two to a photo", () => {
  it("should accept a photo with one row, which is a photo with no candidate foods", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [[row("claude-opus-5-5", 5_000)]] });

    const outcome = await runPhotoEval(options(session, { photos: photos.slice(0, 1) }));

    expect(outcome.runs[0]?.costUsdMicros).toBe(5_000);
    expect(outcome.fallbackPhotos).toBe(0);
  });

  it("should count a photo served by a fallback model, and not call it a mismatch, when an Opus row exists", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [
        [
          row("claude-opus-5-5", 9_000),
          row("claude-other-5-5", 4_000),
          row("claude-haiku-5-5", 1_000),
        ],
        twoCalls("claude-opus-5-5", 9_000, 1_000),
      ],
    });

    const outcome = await runPhotoEval(options(session, { photos: photos.slice(0, 2) }));

    expect(outcome.fallbackPhotos).toBe(1);
    expect(outcome.runs[0]?.costUsdMicros).toBe(14_000);
  });

  it("should still stop when no row at all is the expected model, even with a fallback row", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [[row("claude-other-5-5", 4_000), row("claude-haiku-5-5", 1_000)]],
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/claude-opus-5-5/);
  });
});

describe("a timed_out photo that writes its last row after the response", () => {
  it("should wait, read again and count the late row on its own photo, not the next", async () => {
    const late = row("claude-opus-5-5", 7_000);
    const early = row("claude-opus-5-5", 3_000);
    const next = twoCalls("claude-opus-5-5", 10_000, 1_000);
    let paused = false;
    const posts: unknown[] = [{ kind: "timed_out" }, foodsAnswer];
    let posted = 0;
    let rows: UsageRow[] = [];
    const session: PhotoSession = {
      postPhoto: () => {
        const answer = posts[posted];
        rows = posted === 0 ? [early] : [...rows, ...next];
        posted += 1;
        return Promise.resolve(answer);
      },
      readUsage: () =>
        Promise.resolve(
          paused ? [...rows, late].filter((r, i, all) => all.indexOf(r) === i) : rows,
        ),
      close: () => Promise.resolve(),
    };
    const pause = vi.fn(() => {
      paused = true;
      return Promise.resolve();
    });

    const outcome = await runPhotoEval(options(session, { photos: photos.slice(0, 2), pause }));

    expect(pause).toHaveBeenCalledTimes(1);
    expect(outcome.runs.map(({ costUsdMicros }) => costUsdMicros)).toStrictEqual([10_000, 11_000]);
  });

  it("should not wait after any other answer", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1)] });
    const pause = vi.fn(() => Promise.resolve());

    await runPhotoEval(options(session, { photos: photos.slice(0, 1), pause }));

    expect(pause).not.toHaveBeenCalled();
  });
});

describe("an edge error answer", () => {
  it("should be a harness fault, never a scored answer, when a later photo gets a 500", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1)],
    });

    const outcome = await runPhotoEval(
      options(failsAfterTheFirst(session, new PhotoRouteError(500))),
    );

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial).toStrictEqual({ reason: "the route answered 500" });
  });
});

const closeFails = (session: PhotoSession): PhotoSession => ({
  ...session,
  close: () => Promise.reject(new Error("library text about the database")),
});

describe("a user that cannot be removed", () => {
  const goodRows = () => twoCalls("claude-opus-5-5", 10_000, 1_000);

  it("should return the finished run with a flag, not throw, so the reports can be written", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows(), goodRows(), goodRows()] });

    const outcome = await runPhotoEval(options(closeFails(session)));

    expect(outcome.runs).toHaveLength(3);
    expect(outcome.userNotRemoved).toBe(true);
  });

  it("should return a partial run with the flag too", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows()], postFails: 1 });

    const outcome = await runPhotoEval(options(closeFails(session)));

    expect(outcome.runs).toHaveLength(1);
    expect(outcome.partial).not.toBeNull();
    expect(outcome.userNotRemoved).toBe(true);
  });

  it("should flag nothing when the user was removed", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [goodRows(), goodRows(), goodRows()] });

    expect((await runPhotoEval(options(session))).userNotRemoved).toBe(false);
  });

  it("should throw the original error on a hard stop, and note the user was left behind", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [[]], postFails: 0 });

    const error = await runPhotoEval(options(closeFails(session))).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(Error);
    expect(error instanceof Error && error.message).toBe("The route did not answer");
    expect(wasUserLeftBehind(error)).toBe(true);
  });

  it("should not note a user left behind when the close worked on a hard stop", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [[]], postFails: 0 });

    const error = await runPhotoEval(options(session)).catch((caught: unknown) => caught);

    expect(wasUserLeftBehind(error)).toBe(false);
  });
});

describe("the model check on a later photo", () => {
  const opusRows = () => twoCalls("claude-opus-5-5", 10_000, 1_000);
  const fallbackOnly = () => [row("claude-other-5-5", 4_000), row("claude-haiku-5-5", 1_000)];

  it("should require the expected model on the first photo even when a fallback row is there", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [fallbackOnly()] });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/claude-opus-5-5/);
  });

  it("should count a later photo served wholly by a fallback model and go on", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [opusRows(), fallbackOnly(), opusRows()] });

    const outcome = await runPhotoEval(options(session));

    expect(outcome.runs).toHaveLength(3);
    expect(outcome.partial).toBeNull();
    expect(outcome.fallbackPhotos).toBe(1);
  });

  it("should still stop when a later photo of an Opus run has Haiku rows only", async () => {
    const { session } = fakeSession({
      rowsOfPhoto: [opusRows(), [row("claude-haiku-5-5", 1), row("claude-haiku-5-5", 1)]],
    });

    await expect(runPhotoEval(options(session))).rejects.toThrow(/claude-haiku-5-5/);
  });

  it("should stay strict on every photo of a Haiku run", async () => {
    const haikuRows = () => [row("claude-haiku-5-5", 1), row("claude-haiku-5-5", 1)];
    const { session } = fakeSession({ rowsOfPhoto: [haikuRows(), fallbackOnly()] });

    await expect(runPhotoEval(options(session, { model: "claude-haiku-5-5" }))).rejects.toThrow(
      /claude-other-5-5/,
    );
  });
});

describe("the reason of an error the harness throws itself", () => {
  it("should name the class of a session error", async () => {
    const { session } = fakeSession({ rowsOfPhoto: [twoCalls("claude-opus-5-5", 1, 1)] });

    const outcome = await runPhotoEval(
      options(failsAfterTheFirst(session, new PhotoSessionError("The eval user has no session"))),
    );

    expect(outcome.partial).toStrictEqual({ reason: "PhotoSessionError" });
  });
});
