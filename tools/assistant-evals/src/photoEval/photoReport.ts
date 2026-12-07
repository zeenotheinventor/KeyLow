import type { PhotoFigures, PhotoRun } from "./graders.ts";
import type { PhotoEffort, PhotoModel } from "@keylow/core";

// The two files a run writes (KEY-1168). The JSON may hold food words and stays on the laptop. The Markdown
// shows figures and per-photo lines by file name and kind only, so it can be pasted into a ticket.

export type ReportDetails = Readonly<{
  model: PhotoModel;
  effort: PhotoEffort;
  startedAt: Date;
  budgetUsd: number;
  /** Why the run ended before every photo, or null for a run that finished. */
  partialReason: string | null;
  skippedPhotos: number;
  /** Photos a fallback model served, which the model check counts and does not treat as a mismatch. */
  fallbackPhotos: number;
  /** Removing the eval user failed, so it must be removed by hand. */
  userNotRemoved: boolean;
}>;

const MICROS_PER_USD = 1_000_000;

// The usage rows say which model ran, and nothing says which effort, so the effort is only what the run was told.
const EFFORT_NOTE = "as told, not checked";

const partialOf = (details: ReportDetails, done: number) =>
  details.partialReason === null
    ? null
    : { reason: details.partialReason, done, total: done + details.skippedPhotos };

/**
 * `<model>-<effort>-<timestamp>`, with the time in UTC and no character a file name dislikes, and `-partial` after
 * it for a run that ended before every photo. A run whose user was not removed is still whole, so it has no suffix.
 */
export const reportNameOf = ({ model, effort, startedAt, partialReason }: ReportDetails): string =>
  `${model}-${effort}-${startedAt.toISOString().slice(0, 19).replaceAll(":", "-")}Z${partialReason === null ? "" : "-partial"}`;

export const USER_NOT_REMOVED_LINE =
  "The eval user could not be removed and must be removed by hand.";

const answeredItemsOf = ({ result }: PhotoRun) => (result.kind === "foods" ? result.items : []);

/** Every figure and every photo, with the words the model proposed and the foods weighed. Food words stay on the laptop. */
export function jsonReportOf(
  details: ReportDetails,
  runs: readonly PhotoRun[],
  figures: PhotoFigures,
): string {
  return JSON.stringify(
    {
      model: details.model,
      effort: details.effort,
      effortNote: EFFORT_NOTE,
      startedAt: details.startedAt.toISOString(),
      budgetUsd: details.budgetUsd,
      complete: details.partialReason === null,
      partial: partialOf(details, runs.length),
      userNotRemoved: details.userNotRemoved,
      skippedPhotos: details.skippedPhotos,
      fallbackPhotos: details.fallbackPhotos,
      figures,
      photos: runs.map((run) => ({
        file: run.photo.file,
        kind: run.photo.kind,
        answered: run.result.kind,
        wallMilliseconds: run.wallMilliseconds,
        costUsd: run.costUsdMicros / MICROS_PER_USD,
        weighed: run.photo.items,
        proposed: answeredItemsOf(run).map((item) => ({
          words: item.words,
          grams: item.grams,
          status: item.status,
          ...(item.status === "matched" ? { food: item.food.name } : {}),
        })),
      })),
    },
    null,
    2,
  );
}

const number = (value: number | null, digits: number): string =>
  value === null ? "none" : value.toFixed(digits);

const percent = (value: number | null): string =>
  value === null ? "none" : `${(value * 100).toFixed(1)}%`;

const percentError = (value: number | null): string =>
  value === null ? "none" : `${value.toFixed(1)}%`;

/** The figures and one line per photo by file name and kind. It names no food, so it can be pasted into a ticket. */
export function markdownReportOf(
  details: ReportDetails,
  runs: readonly PhotoRun[],
  figures: PhotoFigures,
): string {
  const { identification, catalogue, portion, calories, kinds, foodOutcomes, cost, latency } =
    figures;
  const partial = partialOf(details, runs.length);
  const lines = [
    `# Photo eval: ${details.model} at effort ${details.effort}`,
    "",
    `Run on ${details.startedAt.toISOString()}. ${runs.length} photos run, budget USD ${details.budgetUsd}.`,
    `The model is checked against the usage rows. The effort ${details.effort} is ${EFFORT_NOTE}.`,
  ];
  if (details.userNotRemoved) {
    lines.splice(2, 0, `**${USER_NOT_REMOVED_LINE}**`, "");
  }
  if (partial !== null) {
    lines.splice(
      2,
      0,
      `**PARTIAL RUN: stopped after ${partial.done} of ${partial.total} photos. Reason: ${partial.reason}. Every figure below is for the photos that ran.**`,
      "",
    );
  }
  lines.push(
    "",
    "## Figures",
    "",
    "The portion figures use the model's grams before the plate's 5 g step.",
    "",
    "| Figure | Value |",
    "| --- | --- |",
    `| Recall of visible items | ${percent(identification.recall)} (${identification.identifiedItems} of ${identification.visibleItems}) |`,
    `| Precision of proposed items | ${percent(identification.precision)} (${identification.rightProposals} of ${identification.proposedItems}) |`,
    `| Catalogue match rate | ${percent(catalogue.rate)} (${catalogue.matched} of ${catalogue.proposedItems}) |`,
    `| Portion error, median, model's grams before the plate's 5 g step | ${percentError(portion.medianPercentError)} over ${portion.pairs} pairs |`,
    `| Portion error, mean, model's grams before the plate's 5 g step | ${percentError(portion.meanPercentError)} |`,
    `| Portions within 25 percent, model's grams before the plate's 5 g step | ${percent(portion.shareWithin25Percent)} |`,
    `| Plate calorie error, median | ${percentError(calories.medianPercentError)} over ${calories.photos} photos |`,
    `| Items left out of the calorie error | ${calories.leftOutItems} |`,
    `| Food photos with no calorie figure | ${foodOutcomes.withoutCalorieFigure} of ${foodOutcomes.foodPhotos} |`,
    `| Food photos answered failed | ${foodOutcomes.failed} |`,
    `| Food photos answered refused | ${foodOutcomes.refused} |`,
    `| Food photos answered timed out | ${foodOutcomes.timedOut} |`,
    `| Food photos answered unclear | ${foodOutcomes.unclear} |`,
    `| No food and unclear photos answered rightly | ${percent(kinds.accuracy)} (${kinds.rightlyAnswered} of ${kinds.notFoodPhotos}) |`,
    `| Food photos called no food | ${percent(kinds.foodCalledNoFoodShare)} (${kinds.foodCalledNoFood} of ${kinds.foodPhotos}) |`,
    `| Food photos called unclear | ${percent(kinds.foodCalledUnclearShare)} (${kinds.foodCalledUnclear} of ${kinds.foodPhotos}) |`,
    `| Photos served by a fallback model | ${details.fallbackPhotos} |`,
    `| Cost per photo, mean (USD) | ${number(cost.meanUsd, 4)} |`,
    `| Cost per photo, 90th percentile (USD) | ${number(cost.p90Usd, 4)} |`,
    `| Cost of the run (USD) | ${number(cost.totalUsd, 4)} |`,
    `| Wall time, 50th percentile | ${number(latency.p50Milliseconds, 0)} ms |`,
    `| Wall time, 95th percentile | ${number(latency.p95Milliseconds, 0)} ms |`,
    "",
    "## Photos",
    "",
    "| File | Kind | Answered | Items proposed | Cost (USD) | Wall time (ms) |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const run of runs) {
    lines.push(
      `| ${run.photo.file} | ${run.photo.kind} | ${run.result.kind} | ${answeredItemsOf(run).length} | ${(run.costUsdMicros / MICROS_PER_USD).toFixed(4)} | ${run.wallMilliseconds} |`,
    );
  }

  return `${lines.join("\n")}\n`;
}
