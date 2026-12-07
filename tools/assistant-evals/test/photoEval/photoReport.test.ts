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
  stoppedForBudget: false,
  skippedPhotos: 0,
};

describe("reportNameOf", () => {
  it("should be the model, the effort and the time, safe in a file name", () => {
    expect(reportNameOf(details)).toBe("claude-opus-5-5-low-2026-12-07T16-30-05Z");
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

  it("should say so when the run stopped at the budget", () => {
    const stopped = markdownReportOf(
      { ...details, stoppedForBudget: true, skippedPhotos: 5 },
      runs,
      gradeAll(runs),
    );

    expect(stopped).toContain("stopped at the budget");
    expect(stopped).toContain("5 photos were not run");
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

  it("should hold no image bytes", () => {
    expect(jsonReportOf(details, runs, gradeAll(runs))).not.toMatch(/[A-Za-z0-9+/]{200,}/);
  });
});
