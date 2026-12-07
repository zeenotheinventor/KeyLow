import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import {
  DEFAULT_PHOTO_EFFORT,
  DEFAULT_PHOTO_MODEL,
  PHOTO_EFFORTS,
  PHOTO_MODELS,
  bytesToBase64,
} from "@keylow/core";

import { gradeAll } from "./graders.ts";
import { readManifest } from "./manifest.ts";
import { jsonReportOf, markdownReportOf, reportNameOf } from "./photoReport.ts";
import { resizePhoto } from "./resize.ts";
import { runPhotoEval } from "./runner.ts";

import type { ManifestPhoto } from "./manifest.ts";
import type { PhotoSession } from "./runner.ts";
import type { PhotoEffort, PhotoModel } from "@keylow/core";

/** Where the set is kept when neither `--dir` nor `KILO_PHOTO_EVAL_DIR` says. Outside the repository, which is public. */
export const DEFAULT_PHOTO_EVAL_DIR = "/Users/dmazino/workspace/keylow-wt/photo-eval";

/** The most a run may spend, in USD, when `--budget-usd` is left out. */
export const DEFAULT_BUDGET_USD = 3;

const USAGE =
  "Usage: check:photos [--dir <folder>] [--model <model>] [--effort <effort>] [--budget-usd <dollars>] [--validate-only] [--out <folder>] [--help]";

const HELP = [
  USAGE,
  "",
  `  --dir <folder>        The set: manifest.json and its photos. Default: $KILO_PHOTO_EVAL_DIR, else ${DEFAULT_PHOTO_EVAL_DIR}.`,
  `  --model <model>       The model the served function is expected to run: ${PHOTO_MODELS.join(", ")}. Default: ${DEFAULT_PHOTO_MODEL}.`,
  `  --effort <effort>     The effort it is expected to run: ${PHOTO_EFFORTS.join(", ")}. Default: ${DEFAULT_PHOTO_EFFORT}.`,
  `  --budget-usd <n>      Stop before the next photo once the run has cost more than this. Default: ${DEFAULT_BUDGET_USD}.`,
  "  --validate-only       Check the manifest and the photo files, call nothing and exit.",
  "  --out <folder>        Where the JSON and Markdown reports go. Default: <dir>/reports.",
  "",
  "The model and the effort are set by ASSISTANT_PHOTO_MODEL and ASSISTANT_PHOTO_EFFORT in the served function's environment,",
  "and the key is in that environment too. This command reads no key. It checks the model against the first photo's usage row.",
  "The photos stay outside the repository. A run needs the local stack and the assistant function served with ASSISTANT_PHOTO=1.",
].join("\n");

export type PhotoCliDependencies = Readonly<{
  /** Opens the eval user and the route. Never called with `--validate-only`. */
  openSession: () => Promise<PhotoSession>;
  /** Milliseconds since the epoch. */
  now: () => number;
}>;

export type PhotoCliOutput = Readonly<{ exitCode: number; stdout: string; stderr: string }>;

const failure = (message: string): PhotoCliOutput => ({ exitCode: 1, stdout: "", stderr: message });

type Options = Readonly<{
  dir: string;
  model: PhotoModel;
  effort: PhotoEffort;
  budgetUsd: number;
  validateOnly: boolean;
  out: string;
  help: boolean;
}>;

function parseOptions(
  args: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
): Options | string {
  let values: Partial<Record<"dir" | "model" | "effort" | "budget-usd" | "out", string>> & {
    "validate-only"?: boolean | undefined;
    help?: boolean | undefined;
  };
  try {
    values = parseArgs({
      // pnpm hands the lone double dash of `pnpm check:photos -- --validate-only` on to the script, so it is dropped here.
      args: args[0] === "--" ? args.slice(1) : [...args],
      options: {
        dir: { type: "string" },
        model: { type: "string" },
        effort: { type: "string" },
        "budget-usd": { type: "string" },
        "validate-only": { type: "boolean" },
        out: { type: "string" },
        help: { type: "boolean" },
      },
      allowPositionals: false,
    }).values;
  } catch {
    return `Unknown or incomplete option. ${USAGE}`;
  }

  // Looking the value up in the allow list gives it its type with no cast.
  const model =
    values.model === undefined
      ? DEFAULT_PHOTO_MODEL
      : PHOTO_MODELS.find((candidate) => candidate === values.model);
  if (model === undefined) {
    return `--model must be one of ${PHOTO_MODELS.join(", ")}.`;
  }
  const effort =
    values.effort === undefined
      ? DEFAULT_PHOTO_EFFORT
      : PHOTO_EFFORTS.find((candidate) => candidate === values.effort);
  if (effort === undefined) {
    return `--effort must be one of ${PHOTO_EFFORTS.join(", ")}.`;
  }
  const budgetUsd =
    values["budget-usd"] === undefined ? DEFAULT_BUDGET_USD : Number(values["budget-usd"]);
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
    return "--budget-usd must be a number above 0.";
  }

  const fromEnvironment = (environment["KILO_PHOTO_EVAL_DIR"] ?? "").trim();
  const dir = values.dir ?? (fromEnvironment === "" ? DEFAULT_PHOTO_EVAL_DIR : fromEnvironment);

  return {
    dir,
    model,
    effort,
    budgetUsd,
    validateOnly: values["validate-only"] === true,
    out: values.out ?? join(dir, "reports"),
    help: values.help === true,
  };
}

const countOf = (photos: readonly ManifestPhoto[], kind: ManifestPhoto["kind"]) =>
  photos.filter((photo) => photo.kind === kind).length;

const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : "unknown error";

/**
 * Runs one `check:photos` command and returns what it prints and its exit code, so a bad option or a bad
 * manifest is a message and never a stack trace. It prints counts, file names and figures, never a food
 * name, and it reads no key: the key lives in the served function's environment.
 */
export async function runPhotoCli(
  argv: readonly string[],
  environment: Readonly<Record<string, string | undefined>>,
  { openSession, now }: PhotoCliDependencies,
): Promise<PhotoCliOutput> {
  const options = parseOptions(argv, environment);
  if (typeof options === "string") {
    return failure(options);
  }
  if (options.help) {
    return { exitCode: 0, stdout: HELP, stderr: "" };
  }

  const reading = await readManifest(options.dir);
  if (!reading.ok) {
    return failure(reading.errors.join("\n"));
  }
  const { photos } = reading.manifest;
  if (options.validateOnly) {
    const counts = `${countOf(photos, "food")} food, ${countOf(photos, "no_food")} no_food, ${countOf(photos, "unclear")} unclear`;
    return {
      exitCode: 0,
      stdout: `The manifest is valid: ${photos.length} photos (${counts}).`,
      stderr: "",
    };
  }

  const startedAt = new Date(now());
  const prepare = async (photo: ManifestPhoto) =>
    bytesToBase64(await resizePhoto(await readFile(join(options.dir, photo.file))));

  try {
    const outcome = await runPhotoEval({
      photos,
      prepare,
      openSession,
      model: options.model,
      budgetUsd: options.budgetUsd,
      now,
    });
    const figures = gradeAll(outcome.runs);
    const details = {
      model: options.model,
      effort: options.effort,
      startedAt,
      budgetUsd: options.budgetUsd,
      stoppedForBudget: outcome.stoppedForBudget,
      skippedPhotos: outcome.skippedPhotos,
    };
    const name = reportNameOf(details);
    await mkdir(options.out, { recursive: true });
    await writeFile(
      join(options.out, `${name}.json`),
      jsonReportOf(details, outcome.runs, figures),
    );
    await writeFile(
      join(options.out, `${name}.md`),
      markdownReportOf(details, outcome.runs, figures),
    );

    const lines = [
      `${outcome.runs.length} photos run for ${options.model} at effort ${options.effort}, USD ${figures.cost.totalUsd.toFixed(4)} spent.`,
    ];
    if (outcome.stoppedForBudget) {
      lines.push(
        `Stopped at the budget of USD ${options.budgetUsd}: ${outcome.skippedPhotos} photos were not run.`,
      );
    }
    lines.push(`Reports: ${join(options.out, name)}.json and .md`);

    return { exitCode: 0, stdout: lines.join("\n"), stderr: "" };
  } catch (error) {
    return failure(`The photo eval stopped: ${errorMessageOf(error)}`);
  }
}
