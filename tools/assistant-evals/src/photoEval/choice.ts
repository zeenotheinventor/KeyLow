import type {
  CalorieErrorFigures,
  CostFigures,
  IdentificationFigures,
  KindAccuracyFigures,
  LatencyFigures,
} from "./graders.ts";
import type { ReportDetails } from "./photoReport.ts";
import type { PhotoEffort, PhotoModel } from "@keylow/core";

// The choice rule of KEY-1169, fixed before the scored runs. A candidate is out when any of the four limits
// below is broken. Of the rest, the best is the one with the lowest median plate calorie error, and the
// choice is the cheapest by mean cost per photo that is within both margins of the best.

/** Recall of the visible items, a fraction from 0 to 1. Below this a candidate is out. */
export const MINIMUM_RECALL = 0.75;

/** Median plate calorie error, in percent. Above this a candidate is out. */
export const MAXIMUM_MEDIAN_CALORIE_ERROR_PERCENT = 35;

/** Accuracy on the no food and unclear photos, a fraction from 0 to 1. Below this a candidate is out. */
export const MINIMUM_KIND_ACCURACY = 0.75;

/** Wall time of the route call at the 95th percentile, in milliseconds. Above this a candidate is out. */
export const MAXIMUM_P95_LATENCY_MILLISECONDS = 25_000;

/** How much worse than the best a candidate's median plate calorie error may be, in percentage points. */
export const CALORIE_ERROR_MARGIN_PERCENTAGE_POINTS = 5;

/** How much lower than the best's a candidate's recall may be, as a fraction. */
export const RECALL_MARGIN = 0.05;

// A difference exactly on a margin counts as within, and 0.80 minus 0.75 is 0.05000000000000004 in floating point.
const COMPARISON_TOLERANCE = 1e-9;

/** What the rule reads from one run's report: its details and its figures, in the units the report uses. */
export type CandidateReport = Readonly<{
  details: Pick<ReportDetails, "model" | "effort" | "partialReason" | "fallbackPhotos">;
  figures: Readonly<{
    identification: Pick<IdentificationFigures, "recall">;
    calories: Pick<CalorieErrorFigures, "medianPercentError">;
    kinds: Pick<KindAccuracyFigures, "accuracy">;
    latency: Pick<LatencyFigures, "p95Milliseconds">;
    cost: Pick<CostFigures, "meanUsd">;
  }>;
}>;

export type ChoiceFigure =
  "recall" | "median_calorie_error" | "kind_accuracy" | "p95_latency" | "mean_cost";

export type OutReason =
  | Readonly<{ kind: "partial_run"; reason: string }>
  | Readonly<{ kind: "fallback_photos"; count: number }>
  | Readonly<{ kind: "missing_fallback_photos" }>
  | Readonly<{ kind: "missing_figure"; figure: ChoiceFigure }>
  | Readonly<{
      kind: "outside_limit";
      figure: ChoiceFigure;
      value: number;
      limit: number;
      direction: "below" | "above";
    }>;

export type CandidateVerdict = Readonly<{ model: PhotoModel; effort: PhotoEffort }> &
  (
    | Readonly<{ status: "in" }>
    | Readonly<{ status: "out"; reasons: readonly [OutReason, ...OutReason[]] }>
  );

export type ChoiceResult =
  | Readonly<{
      kind: "chosen";
      model: PhotoModel;
      effort: PhotoEffort;
      candidates: readonly CandidateVerdict[];
    }>
  | Readonly<{ kind: "none"; candidates: readonly CandidateVerdict[] }>;

type Measured = Readonly<{
  report: CandidateReport;
  recall: number;
  medianError: number;
  cost: number;
}>;

const isFigure = (value: number | null): value is number =>
  value !== null && Number.isFinite(value);

function reasonsOf({ details, figures }: CandidateReport): OutReason[] {
  const reasons: OutReason[] = [];
  if (details.partialReason !== null) {
    reasons.push({ kind: "partial_run", reason: details.partialReason });
  }
  // A photo a fallback model read is not the candidate's own work, so a count that cannot be trusted is out too.
  if (!Number.isFinite(details.fallbackPhotos) || details.fallbackPhotos < 0) {
    reasons.push({ kind: "missing_fallback_photos" });
  } else if (details.fallbackPhotos > 0) {
    reasons.push({ kind: "fallback_photos", count: details.fallbackPhotos });
  }
  const check = (
    figure: ChoiceFigure,
    value: number | null,
    limit: number | null,
    direction: "below" | "above",
  ) => {
    if (!isFigure(value)) {
      reasons.push({ kind: "missing_figure", figure });
    } else if (limit !== null && (direction === "below" ? value < limit : value > limit)) {
      reasons.push({ kind: "outside_limit", figure, value, limit, direction });
    }
  };
  check("recall", figures.identification.recall, MINIMUM_RECALL, "below");
  check(
    "median_calorie_error",
    figures.calories.medianPercentError,
    MAXIMUM_MEDIAN_CALORIE_ERROR_PERCENT,
    "above",
  );
  check("kind_accuracy", figures.kinds.accuracy, MINIMUM_KIND_ACCURACY, "below");
  check("p95_latency", figures.latency.p95Milliseconds, MAXIMUM_P95_LATENCY_MILLISECONDS, "above");
  // The mean cost has no limit, but a candidate with no cost cannot be compared on it.
  check("mean_cost", figures.cost.meanUsd, null, "above");

  return reasons;
}

function measured(report: CandidateReport): Measured | null {
  const { recall } = report.figures.identification;
  const { medianPercentError } = report.figures.calories;
  const { meanUsd } = report.figures.cost;

  return isFigure(recall) && isFigure(medianPercentError) && isFigure(meanUsd)
    ? { report, recall, medianError: medianPercentError, cost: meanUsd }
    : null;
}

// The first of the list that is least by the compare function, so a full tie goes to the order given.
const leastOf = <Item>(
  items: readonly Item[],
  compare: (a: Item, b: Item) => number,
): Item | undefined =>
  items.reduce<Item | undefined>(
    (least, item) => (least === undefined || compare(item, least) < 0 ? item : least),
    undefined,
  );

const verdictOf = (report: CandidateReport): CandidateVerdict => {
  const { model, effort } = report.details;
  const [first, ...rest] = reasonsOf(report);

  return first === undefined
    ? { model, effort, status: "in" }
    : { model, effort, status: "out", reasons: [first, ...rest] };
};

/**
 * Applies the choice rule to the reports of the candidates, in the order given. It says for each candidate
 * whether it is out and every reason, and which one is chosen, or that none is. Edges the rule leaves open:
 * a figure exactly on a limit or a margin is in, a PARTIAL run, a run in which a fallback model read a photo
 * (or whose count of those is missing) or a missing figure puts a candidate out with its own reason, a tie on
 * cost goes to the lower median calorie error and then to the order given, and the best is the lowest median
 * calorie error among the candidates that are in, a tie going to the higher recall and then to the order given.
 */
export function choosePhotoModel(reports: readonly CandidateReport[]): ChoiceResult {
  const candidates = reports.map(verdictOf);
  const inCandidates = reports
    .filter((_report, index) => candidates[index]?.status === "in")
    .map(measured)
    .filter((candidate) => candidate !== null);

  const best = leastOf(
    inCandidates,
    (a, b) => a.medianError - b.medianError || b.recall - a.recall,
  );
  if (best === undefined) {
    return { kind: "none", candidates };
  }

  const withinMargins = inCandidates.filter(
    ({ medianError, recall }) =>
      medianError - best.medianError <=
        CALORIE_ERROR_MARGIN_PERCENTAGE_POINTS + COMPARISON_TOLERANCE &&
      best.recall - recall <= RECALL_MARGIN + COMPARISON_TOLERANCE,
  );
  const chosen = leastOf(withinMargins, (a, b) => a.cost - b.cost || a.medianError - b.medianError);
  if (chosen === undefined) {
    return { kind: "none", candidates };
  }

  const { model, effort } = chosen.report.details;

  return { kind: "chosen", model, effort, candidates };
}
