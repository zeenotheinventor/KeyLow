import type { PhotoFigures, PhotoRun } from "./graders.ts";
import type { PhotoEffort, PhotoModel } from "@keylow/core";

// The two files a run writes (KEY-1168). The JSON may hold food words and stays on the laptop. The Markdown
// shows figures and per-photo lines by file name and kind only, so it can be pasted into a ticket.

export type ReportDetails = Readonly<{
  model: PhotoModel;
  effort: PhotoEffort;
  startedAt: Date;
  budgetUsd: number;
  stoppedForBudget: boolean;
  skippedPhotos: number;
}>;

const MICROS_PER_USD = 1_000_000;

/** `<model>-<effort>-<timestamp>`, with the time in UTC and no character a file name dislikes. */
export const reportNameOf = ({ model, effort, startedAt }: ReportDetails): string =>
  `${model}-${effort}-${startedAt.toISOString().slice(0, 19).replaceAll(":", "-")}Z`;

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
      startedAt: details.startedAt.toISOString(),
      budgetUsd: details.budgetUsd,
      stoppedForBudget: details.stoppedForBudget,
      skippedPhotos: details.skippedPhotos,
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
  const { identification, catalogue, portion, calories, kinds, cost, latency } = figures;
  const lines = [
    `# Photo eval: ${details.model} at effort ${details.effort}`,
    "",
    `Run on ${details.startedAt.toISOString()}. ${runs.length} photos run, budget USD ${details.budgetUsd}.`,
  ];
  if (details.stoppedForBudget) {
    lines.push(
      "",
      `The run stopped at the budget, so ${details.skippedPhotos} photos were not run and every figure below is for the photos that were.`,
    );
  }
  lines.push(
    "",
    "## Figures",
    "",
    "| Figure | Value |",
    "| --- | --- |",
    `| Recall of visible items | ${percent(identification.recall)} (${identification.identifiedItems} of ${identification.visibleItems}) |`,
    `| Precision of proposed items | ${percent(identification.precision)} (${identification.rightProposals} of ${identification.proposedItems}) |`,
    `| Catalogue match rate | ${percent(catalogue.rate)} (${catalogue.matched} of ${catalogue.proposedItems}) |`,
    `| Portion error, median | ${percentError(portion.medianPercentError)} over ${portion.pairs} pairs |`,
    `| Portion error, mean | ${percentError(portion.meanPercentError)} |`,
    `| Portions within 25 percent | ${percent(portion.shareWithin25Percent)} |`,
    `| Plate calorie error, median | ${percentError(calories.medianPercentError)} over ${calories.photos} photos |`,
    `| Items left out of the calorie error | ${calories.leftOutItems} |`,
    `| No food and unclear photos answered rightly | ${percent(kinds.accuracy)} (${kinds.rightlyAnswered} of ${kinds.notFoodPhotos}) |`,
    `| Food photos called no food | ${percent(kinds.foodCalledNoFoodShare)} (${kinds.foodCalledNoFood} of ${kinds.foodPhotos}) |`,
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
