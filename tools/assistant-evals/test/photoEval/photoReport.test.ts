import { describe, expect, it } from "vitest";

import { gradeAll } from "../../src/photoEval/graders.ts";
import { jsonReportOf, markdownReportOf, reportNameOf } from "../../src/photoEval/photoReport.ts";

import type { PhotoRun } from "../../src/photoEval/graders.ts";
import type { ReportDetails } from "../../src/photoEval/photoReport.ts";

const runs: PhotoRun[] = [
  {
    photo: {
      file: "photos/001.jpg",
      kind: "food",
      items: [{ name: "Test rice", aliases: ["plain rice"], grams: 200, visible: true }],
    },
    result: {
      kind: "foods",
      items: [
        { status: "not_found", words: "mystery sauce", grams: 30 },
        { status: "not_found", words: "boiled test rice", grams: 150 },
      ],
    },
    wallMilliseconds: 2500,
    costUsdMicros: 21_000,
  },
  {
    photo: { file: "photos/002.jpg", kind: "no_food", items: [] },
    result: { kind: "no_food" },
    wallMilliseconds: 1200,
    costUsdMicros: 4_000,
  },
];

const details: ReportDetails = {
  model: "claude-opus-5-5",
  effort: "low",
  startedAt: new Date("2026-12-07T16:30:05.123Z"),
  budgetUsd: 3,
  partialReason: null,
  skippedPhotos: 0,
  fallbackPhotos: 0,
  userNotRemoved: false,
};

describe("reportNameOf", () => {
  it("should be the model, the effort and the time, safe in a file name", () => {
    expect(reportNameOf(details)).toBe("claude-opus-5-5-low-2026-12-07T16-30-05Z");
  });
});

describe("the name of a report of a partial run", () => {
  it("should end in -partial, and stay the plain name when only the user was not removed", () => {
    expect(reportNameOf({ ...details, partialReason: "the budget was reached" })).toBe(
      "claude-opus-5-5-low-2026-12-07T16-30-05Z-partial",
    );
    expect(reportNameOf({ ...details, userNotRemoved: true })).toBe(
      "claude-opus-5-5-low-2026-12-07T16-30-05Z",
    );
  });
});

describe("markdownReportOf", () => {
  const markdown = markdownReportOf(details, runs, gradeAll(runs));

  it("should hold no food name, neither a weighed one, an alias nor a proposed one", () => {
    for (const name of ["Test rice", "test rice", "plain rice", "mystery sauce"]) {
      expect(markdown.toLowerCase()).not.toContain(name.toLowerCase());
    }
  });

  it("should name the model and effort and show the figures", () => {
    expect(markdown).toContain("claude-opus-5-5");
    expect(markdown).toContain("low");
    expect(markdown).toContain("Recall");
    expect(markdown).toContain("0.025");
  });

  it("should list each photo by file name and kind only", () => {
    expect(markdown).toContain("photos/001.jpg");
    expect(markdown).toContain("photos/002.jpg");
    expect(markdown).toMatch(/\| photos\/001\.jpg \| food \| foods \| 2 \|/);
  });

  it("should carry no partial marker for a run that finished", () => {
    expect(markdown).not.toContain("PARTIAL");
  });

  it("should mark a partial run at the top with the reason and how many photos were done", () => {
    const partial = markdownReportOf(
      { ...details, partialReason: "the route answered notice resting", skippedPhotos: 5 },
      runs,
      gradeAll(runs),
    );

    const firstLines = partial.split("\n").slice(0, 6).join("\n");
    expect(firstLines).toContain("PARTIAL RUN");
    expect(firstLines).toContain("2 of 7 photos");
    expect(firstLines).toContain("the route answered notice resting");
  });

  it("should say in plain words when the eval user was not removed, and not otherwise", () => {
    const left = markdownReportOf({ ...details, userNotRemoved: true }, runs, gradeAll(runs));

    expect(left).toContain("The eval user could not be removed and must be removed by hand.");
    expect(markdown).not.toContain("could not be removed");
  });

  it("should say the effort is as told and not checked", () => {
    expect(markdown).toContain("as told, not checked");
  });

  it("should label the portion figures as the model's grams before the plate's 5 g step", () => {
    expect(markdown).toMatch(/Portion error, median.*before the plate's 5 g step/);
    expect(markdown).toMatch(/Portion error, mean.*before the plate's 5 g step/);
    expect(markdown).toMatch(/Portions within 25 percent.*before the plate's 5 g step/);
  });

  it("should show how many food photos have no calorie figure and the answers that were not food", () => {
    const foodPhotoAnswered = (
      number: number,
      kind: "failed" | "refused" | "timed_out" | "unclear",
    ): PhotoRun => ({
      photo: { file: `photos/00${number}.jpg`, kind: "food", items: [] },
      result: { kind },
      wallMilliseconds: 1000,
      costUsdMicros: 1000,
    });
    const failing: PhotoRun[] = [
      ...runs,
      foodPhotoAnswered(3, "failed"),
      foodPhotoAnswered(4, "refused"),
      foodPhotoAnswered(5, "timed_out"),
      foodPhotoAnswered(6, "unclear"),
    ];

    const text = markdownReportOf(details, failing, gradeAll(failing));

    expect(text).toContain("| Food photos with no calorie figure | 5 of 5 |");
    expect(text).toContain("| Food photos answered failed | 1 |");
    expect(text).toContain("| Food photos answered refused | 1 |");
    expect(text).toContain("| Food photos answered timed out | 1 |");
    expect(text).toContain("| Food photos answered unclear | 1 |");
  });

  it("should count the photos served by a fallback model in both reports", () => {
    const withFallback = { ...details, fallbackPhotos: 3 };

    expect(markdownReportOf(withFallback, runs, gradeAll(runs))).toContain(
      "| Photos served by a fallback model | 3 |",
    );
    expect(JSON.parse(jsonReportOf(withFallback, runs, gradeAll(runs)))).toMatchObject({
      fallbackPhotos: 3,
    });
  });

  it("should show the food photos called unclear next to those called no food", () => {
    expect(markdown).toContain("| Food photos called unclear |");
  });

  it("should print no em dash and no double hyphen standing in for one", () => {
    expect(markdown).not.toContain("\u2014");
    expect(markdown).not.toContain(" -- ");
  });
});

describe("jsonReportOf", () => {
  it("should keep the food words, which stay on the laptop, and the figures", () => {
    const parsed: unknown = JSON.parse(jsonReportOf(details, runs, gradeAll(runs)));

    const text = JSON.stringify(parsed);
    expect(text).toContain("mystery sauce");
    expect(text).toContain("Test rice");
    expect(text).toContain('"model":"claude-opus-5-5"');
    expect(text).toContain('"costUsd":0.021');
  });

  it("should carry the partial marker with the reason and the count, and null when the run finished", () => {
    const partial: unknown = JSON.parse(
      jsonReportOf(
        { ...details, partialReason: "the route answered notice resting", skippedPhotos: 5 },
        runs,
        gradeAll(runs),
      ),
    );
    const finished: unknown = JSON.parse(jsonReportOf(details, runs, gradeAll(runs)));

    expect(partial).toMatchObject({
      partial: { reason: "the route answered notice resting", done: 2, total: 7 },
    });
    expect(finished).toMatchObject({ partial: null });
  });

  it("should say whether every photo ran, apart from whether the user was removed", () => {
    const partial = { ...details, partialReason: "the budget was reached", skippedPhotos: 1 };

    const complete: unknown = JSON.parse(jsonReportOf(details, runs, gradeAll(runs)));
    const stopped: unknown = JSON.parse(jsonReportOf(partial, runs, gradeAll(runs)));
    const left: unknown = JSON.parse(
      jsonReportOf({ ...details, userNotRemoved: true }, runs, gradeAll(runs)),
    );

    expect(complete).toMatchObject({ complete: true, userNotRemoved: false });
    expect(stopped).toMatchObject({ complete: false, userNotRemoved: false });
    expect(left).toMatchObject({ complete: true, userNotRemoved: true });
  });

  it("should say the effort is as told and not checked", () => {
    expect(JSON.parse(jsonReportOf(details, runs, gradeAll(runs)))).toMatchObject({
      effort: "low",
      effortNote: "as told, not checked",
    });
  });

  it("should hold the counts of food photos with no calorie figure and of each answer that was not food", () => {
    expect(JSON.parse(jsonReportOf(details, runs, gradeAll(runs)))).toMatchObject({
      figures: {
        foodOutcomes: {
          foodPhotos: 1,
          withoutCalorieFigure: 1,
          failed: 0,
          refused: 0,
          timedOut: 0,
          unclear: 0,
        },
        kinds: { foodCalledUnclear: 0 },
      },
    });
  });

  it("should hold no image bytes", () => {
    expect(jsonReportOf(details, runs, gradeAll(runs))).not.toMatch(/[A-Za-z0-9+/]{200,}/);
  });
});
