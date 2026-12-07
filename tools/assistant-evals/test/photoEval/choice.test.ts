import { describe, expect, it } from "vitest";

import {
  choosePhotoModel,
  MAXIMUM_MEDIAN_CALORIE_ERROR_PERCENT,
  MAXIMUM_P95_LATENCY_MILLISECONDS,
  MINIMUM_KIND_ACCURACY,
  MINIMUM_RECALL,
  RECALL_MARGIN,
  CALORIE_ERROR_MARGIN_PERCENTAGE_POINTS,
} from "../../src/photoEval/choice.ts";

import type { CandidateReport, ChoiceResult } from "../../src/photoEval/choice.ts";

describe("the thresholds", () => {
  it("should put the recall floor at 0.75", () => {
    expect(MINIMUM_RECALL).toBe(0.75);
  });

  it("should put the median plate calorie error ceiling at 35 percent", () => {
    expect(MAXIMUM_MEDIAN_CALORIE_ERROR_PERCENT).toBe(35);
  });

  it("should put the no food and unclear accuracy floor at 0.75", () => {
    expect(MINIMUM_KIND_ACCURACY).toBe(0.75);
  });

  it("should put the 95th percentile latency ceiling at 25 000 milliseconds", () => {
    expect(MAXIMUM_P95_LATENCY_MILLISECONDS).toBe(25_000);
  });

  it("should put the calorie error margin at 5 percentage points", () => {
    expect(CALORIE_ERROR_MARGIN_PERCENTAGE_POINTS).toBe(5);
  });

  it("should put the recall margin at 0.05", () => {
    expect(RECALL_MARGIN).toBe(0.05);
  });
});

type Figures = Readonly<{
  recall: number | null;
  medianError: number | null;
  kindAccuracy: number | null;
  p95: number | null;
  cost: number | null;
}>;

const goodFigures: Figures = {
  recall: 0.9,
  medianError: 20,
  kindAccuracy: 0.9,
  p95: 10_000,
  cost: 0.02,
};

function report(
  model: CandidateReport["details"]["model"],
  figures: Partial<Figures> = {},
  partialReason: string | null = null,
  fallbackPhotos = 0,
): CandidateReport {
  const merged = { ...goodFigures, ...figures };

  return {
    details: { model, effort: "low", partialReason, fallbackPhotos },
    figures: {
      identification: { recall: merged.recall },
      calories: { medianPercentError: merged.medianError },
      kinds: { accuracy: merged.kindAccuracy },
      latency: { p95Milliseconds: merged.p95 },
      cost: { meanUsd: merged.cost },
    },
  };
}

const opus = (figures?: Partial<Figures>, partialReason?: string | null, fallbackPhotos?: number) =>
  report("claude-opus-5-5", figures, partialReason, fallbackPhotos);
const haiku = (
  figures?: Partial<Figures>,
  partialReason?: string | null,
  fallbackPhotos?: number,
) => report("claude-haiku-5-5", figures, partialReason, fallbackPhotos);

const verdictOf = (result: ChoiceResult, model: string) =>
  result.candidates.find((candidate) => candidate.model === model);

describe("choosePhotoModel", () => {
  it("should choose none for an empty list", () => {
    expect(choosePhotoModel([])).toEqual({ kind: "none", candidates: [] });
  });

  describe("when every candidate is out", () => {
    it("should choose none and give each reason", () => {
      const result = choosePhotoModel([opus({ recall: 0.5 }), haiku({ medianError: 50 })]);

      expect(result.kind).toBe("none");
      expect(verdictOf(result, "claude-opus-5-5")).toEqual({
        model: "claude-opus-5-5",
        effort: "low",
        status: "out",
        reasons: [
          { kind: "outside_limit", figure: "recall", value: 0.5, limit: 0.75, direction: "below" },
        ],
      });
      expect(verdictOf(result, "claude-haiku-5-5")?.status).toBe("out");
    });
  });

  describe("when one candidate is in", () => {
    it("should choose it even though the other is cheaper and out", () => {
      const result = choosePhotoModel([haiku({ cost: 0.001, recall: 0.2 }), opus()]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-opus-5-5", effort: "low" });
      expect(verdictOf(result, "claude-opus-5-5")).toEqual({
        model: "claude-opus-5-5",
        effort: "low",
        status: "in",
      });
    });
  });

  describe("when two candidates are in", () => {
    it("should choose the cheaper one that is within both margins of the best", () => {
      const result = choosePhotoModel([
        opus({ medianError: 15, recall: 0.9, cost: 0.05 }),
        haiku({ medianError: 18, recall: 0.88, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should keep the best when the cheaper one is more than 5 points worse on calories", () => {
      const result = choosePhotoModel([
        opus({ medianError: 15, cost: 0.05 }),
        haiku({ medianError: 20.5, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-opus-5-5" });
    });

    it("should keep the best when the cheaper one has a recall more than 0.05 lower", () => {
      const result = choosePhotoModel([
        opus({ medianError: 15, recall: 0.95, cost: 0.05 }),
        haiku({ medianError: 16, recall: 0.89, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-opus-5-5" });
    });
  });

  describe("the reasons a candidate is out", () => {
    it.each([
      ["recall", { recall: 0.7499 }],
      ["median plate calorie error", { medianError: 35.01 }],
      ["no food and unclear accuracy", { kindAccuracy: 0.7499 }],
      ["95th percentile latency", { p95: 25_001 }],
    ])("should put a candidate out for a %s past its limit", (_name, figures) => {
      const result = choosePhotoModel([opus(figures)]);

      expect(result.kind).toBe("none");
      expect(verdictOf(result, "claude-opus-5-5")?.status).toBe("out");
    });

    it.each([
      ["recall", { recall: 0.75 }],
      ["median plate calorie error", { medianError: 35 }],
      ["no food and unclear accuracy", { kindAccuracy: 0.75 }],
      ["95th percentile latency", { p95: 25_000 }],
    ])("should keep a candidate whose %s is exactly on its limit", (_name, figures) => {
      expect(choosePhotoModel([opus(figures)]).kind).toBe("chosen");
    });

    it("should list every reason when a candidate is out for more than one", () => {
      const result = choosePhotoModel([opus({ recall: 0.1, p95: 30_000, medianError: 80 })]);
      const verdict = verdictOf(result, "claude-opus-5-5");

      expect(verdict).toMatchObject({
        status: "out",
        reasons: [
          { kind: "outside_limit", figure: "recall", value: 0.1, limit: 0.75, direction: "below" },
          {
            kind: "outside_limit",
            figure: "median_calorie_error",
            value: 80,
            limit: 35,
            direction: "above",
          },
          {
            kind: "outside_limit",
            figure: "p95_latency",
            value: 30_000,
            limit: 25_000,
            direction: "above",
          },
        ],
      });
    });

    it("should put a PARTIAL run out with its own reason", () => {
      const result = choosePhotoModel([opus({}, "the budget was reached")]);

      expect(verdictOf(result, "claude-opus-5-5")).toMatchObject({
        status: "out",
        reasons: [{ kind: "partial_run", reason: "the budget was reached" }],
      });
    });

    it("should put a run that a fallback model read some photos of out with its own reason", () => {
      const result = choosePhotoModel([opus({}, null, 3), haiku({ recall: 0.8 })]);

      expect(verdictOf(result, "claude-opus-5-5")).toMatchObject({
        status: "out",
        reasons: [{ kind: "fallback_photos", count: 3 }],
      });
      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should keep a run with no photo read by a fallback model", () => {
      expect(choosePhotoModel([opus({}, null, 0)]).kind).toBe("chosen");
    });

    it.each([
      ["not a number", Number.NaN],
      ["infinite", Number.POSITIVE_INFINITY],
      ["negative", -1],
    ])("should put a run out when its fallback photo count is %s", (_name, count) => {
      const result = choosePhotoModel([opus({}, null, count), haiku({ recall: 0.8 })]);

      expect(verdictOf(result, "claude-opus-5-5")).toMatchObject({
        status: "out",
        reasons: [{ kind: "missing_fallback_photos" }],
      });
      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should list the fallback reason after the partial run and before the figures", () => {
      const result = choosePhotoModel([opus({ recall: 0.1 }, "the budget was reached", 2)]);

      expect(verdictOf(result, "claude-opus-5-5")).toMatchObject({
        reasons: [
          { kind: "partial_run" },
          { kind: "fallback_photos", count: 2 },
          { kind: "outside_limit", figure: "recall" },
        ],
      });
    });

    it.each([
      ["recall", { recall: null }, "recall"],
      ["median plate calorie error", { medianError: null }, "median_calorie_error"],
      ["accuracy", { kindAccuracy: null }, "kind_accuracy"],
      ["latency", { p95: null }, "p95_latency"],
      ["mean cost", { cost: null }, "mean_cost"],
      ["a recall that is not a number", { recall: Number.NaN }, "recall"],
      ["an infinite cost", { cost: Number.POSITIVE_INFINITY }, "mean_cost"],
    ])("should put a candidate with no %s out with its own reason", (_name, figures, figure) => {
      const result = choosePhotoModel([opus(figures), haiku({ recall: 0.8 })]);

      expect(verdictOf(result, "claude-opus-5-5")).toMatchObject({
        status: "out",
        reasons: [{ kind: "missing_figure", figure }],
      });
      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });
  });

  describe("the edges", () => {
    it("should count a calorie error difference of exactly 5 points as within", () => {
      const result = choosePhotoModel([
        opus({ medianError: 10, cost: 0.05 }),
        haiku({ medianError: 15, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should count a recall difference of exactly 0.05 as within, despite floating point", () => {
      // 0.80 - 0.75 is 0.05000000000000004 in floating point.
      const result = choosePhotoModel([
        opus({ recall: 0.8, medianError: 10, cost: 0.05 }),
        haiku({ recall: 0.75, medianError: 10.5, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should break a tie on cost by the lower median calorie error", () => {
      const result = choosePhotoModel([
        opus({ medianError: 18, cost: 0.02 }),
        haiku({ medianError: 15, cost: 0.02 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should break a tie on cost and error by the order given", () => {
      const first = choosePhotoModel([opus(), haiku()]);
      const second = choosePhotoModel([haiku(), opus()]);

      expect(first).toMatchObject({ kind: "chosen", model: "claude-opus-5-5" });
      expect(second).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    describe("when two candidates tie on the lowest median calorie error", () => {
      const tiedA = () => report("claude-opus-5-5", { medianError: 10, recall: 0.8, cost: 0.05 });
      const tiedB = () => report("claude-haiku-5-5", { medianError: 10, recall: 0.9, cost: 0.06 });
      const tiedC = () => report("claude-opus-5-5", { medianError: 12, recall: 0.76, cost: 0.01 });

      // The higher recall makes B the best, so C (0.14 below) and A (0.10 below) are outside the recall margin.
      it.each([
        ["A, B, C", () => [tiedA(), tiedB(), tiedC()]],
        ["C, B, A", () => [tiedC(), tiedB(), tiedA()]],
        ["B, C, A", () => [tiedB(), tiedC(), tiedA()]],
      ])("should take the best as the one with the higher recall, given %s", (_order, reports) => {
        expect(choosePhotoModel(reports())).toMatchObject({
          kind: "chosen",
          model: "claude-haiku-5-5",
        });
      });
    });

    it("should measure the margins from the best candidate that is in, not from one that is out", () => {
      const result = choosePhotoModel([
        opus({ medianError: 1, recall: 0.2, cost: 0.1 }),
        opus({ medianError: 30, cost: 0.05 }),
        haiku({ medianError: 34, cost: 0.01 }),
      ]);

      expect(result).toMatchObject({ kind: "chosen", model: "claude-haiku-5-5" });
    });

    it("should name the chosen candidate's effort", () => {
      const high = { ...opus(), details: { ...opus().details, effort: "medium" as const } };

      expect(choosePhotoModel([high])).toMatchObject({ kind: "chosen", effort: "medium" });
    });
  });
});
