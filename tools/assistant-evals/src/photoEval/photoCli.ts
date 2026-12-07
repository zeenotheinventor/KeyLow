import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
import {
  isInsideGitRepository,
  readPhotoBytes,
  resolveFolder,
  writeReports,
} from "./photoFiles.ts";
import {
  USER_NOT_REMOVED_LINE,
  jsonReportOf,
  markdownReportOf,
  reportNameOf,
} from "./photoReport.ts";
import { resizePhoto } from "./resize.ts";
import { runPhotoEval, wasUserLeftBehind } from "./runner.ts";

import type { ManifestPhoto } from "./manifest.ts";
import type { PhotoSession } from "./runner.ts";
import type { PhotoEffort, PhotoModel } from "@keylow/core";

/** Where the set is kept when neither `--dir` nor `KILO_PHOTO_EVAL_DIR` says. Outside the repository, which is public. */
export const DEFAULT_PHOTO_EVAL_DIR = "/Users/dmazino/workspace/keylow-wt/photo-eval";

/** The most a run may spend, in USD, when `--budget-usd` is left out. */
export const DEFAULT_BUDGET_USD = 3;

/**
 * The most `--budget-usd` accepts, in USD. It is the largest choice of the workflow's `photoBudgetUsd` input
 * (`.github/workflows/assistant-evals.yml`), so the two must move together.
 */
export const MAXIMUM_BUDGET_USD = 5;

const USAGE = `Usage: check:photos [--dir <folder>] [--model <model>] [--effort <effort>] [--budget-usd <dollars, at most ${MAXIMUM_BUDGET_USD}>] [--validate-only] [--out <folder>] [--help]`;

const HELP = [
  USAGE,
  "",
  `  --dir <folder>        The set: manifest.json and its photos. Default: $KILO_PHOTO_EVAL_DIR, else ${DEFAULT_PHOTO_EVAL_DIR}.`,
  `  --model <model>       The model the served function is expected to run: ${PHOTO_MODELS.join(", ")}. Default: ${DEFAULT_PHOTO_MODEL}.`,
  `  --effort <effort>     The effort it is told to have run: ${PHOTO_EFFORTS.join(", ")}. Required for a run, because the usage rows cannot confirm it.`,
  `  --budget-usd <n>      Stop before the next photo once the run has cost more than this, at most USD ${MAXIMUM_BUDGET_USD}. Default: ${DEFAULT_BUDGET_USD}.`,
  "  --validate-only       Check the manifest and the photo files, call nothing and exit.",
  "  --out <folder>        Where the JSON and Markdown reports go. Default: <dir>/reports. Never inside the repository, which is public.",
  "",
  "The model and the effort are set by ASSISTANT_PHOTO_MODEL and ASSISTANT_PHOTO_EFFORT in the served function's environment,",
  "and the key is in that environment too. This command reads no key. It checks the model against every photo's usage rows.",
  "A run that ends early (a fault of the stack, a failed call or the budget) still writes its reports, marked PARTIAL, and exits 1.",
  "The photos stay outside the repository. A run needs the local stack and the assistant function served with ASSISTANT_PHOTO=1.",
].join("\n");

export type PhotoCliDependencies = Readonly<{
  /** Opens the eval user and the route. Never called with `--validate-only`. */
  openSession: () => Promise<PhotoSession>;
  /** Milliseconds since the epoch. */
  now: () => number;
  /** Waits that many milliseconds. Left out, a run does not wait for a late usage row. */
  pause?: (milliseconds: number) => Promise<void>;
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
  if (budgetUsd > MAXIMUM_BUDGET_USD) {
    return `--budget-usd must be at most USD ${MAXIMUM_BUDGET_USD}.`;
  }

  // Nothing in the usage rows says which effort ran, so a run must be told it and a check need not be.
  if (values.effort === undefined && values["validate-only"] !== true && values.help !== true) {
    return `--effort is required for a run, because it cannot be checked. Pass one of ${PHOTO_EFFORTS.join(", ")}.`;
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

// The root of the repository, found from where this file lives, so it does not depend on the working folder.
const REPOSITORY_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

// Whether the folder, with its links followed, is the repository or inside it.
async function isInsideRepository(folder: string): Promise<boolean> {
  const path = relative(await resolveFolder(REPOSITORY_ROOT), await resolveFolder(folder));

  return path === "" || (path !== ".." && !path.startsWith("../") && !isAbsolute(path));
}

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
  { openSession, now, pause }: PhotoCliDependencies,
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

  if (
    (await isInsideRepository(resolve(options.out))) ||
    (await isInsideGitRepository(options.out))
  ) {
    return failure(
      "--out must be outside the repository and any other git repository, because a report there could publish food names.",
    );
  }

  const startedAt = new Date(now());
  const prepare = async (photo: ManifestPhoto) =>
    bytesToBase64(await resizePhoto(await readPhotoBytes(options.dir, photo.file)));

  try {
    const outcome = await runPhotoEval({
      photos,
      prepare,
      openSession,
      model: options.model,
      budgetUsd: options.budgetUsd,
      now,
      pause,
    });
    const figures = gradeAll(outcome.runs);
    const details = {
      model: options.model,
      effort: options.effort,
      startedAt,
      budgetUsd: options.budgetUsd,
      partialReason: outcome.partial?.reason ?? null,
      skippedPhotos: outcome.skippedPhotos,
      fallbackPhotos: outcome.fallbackPhotos,
      userNotRemoved: outcome.userNotRemoved,
    };
    const name = reportNameOf(details);
    await writeReports(
      options.out,
      name,
      jsonReportOf(details, outcome.runs, figures),
      markdownReportOf(details, outcome.runs, figures),
    );

    const spent = `USD ${figures.cost.totalUsd.toFixed(4)} spent.`;
    const reports = `Reports: ${join(options.out, name)}.json and .md`;
    const stderr = [
      ...(outcome.partial === null
        ? []
        : [
            `PARTIAL RUN: stopped after ${outcome.runs.length} of ${photos.length} photos. Reason: ${outcome.partial.reason}.`,
          ]),
      ...(outcome.userNotRemoved ? [USER_NOT_REMOVED_LINE] : []),
    ].join("\n");
    const counted =
      outcome.partial === null
        ? `${outcome.runs.length} photos`
        : `${outcome.runs.length} of ${photos.length} photos`;

    return {
      exitCode: stderr === "" ? 0 : 1,
      stdout: `${counted} run for ${options.model} at effort ${options.effort}, ${spent}\n${reports}`,
      stderr,
    };
  } catch (error) {
    const message = `The photo eval stopped: ${errorMessageOf(error)}`;

    return failure(wasUserLeftBehind(error) ? `${message}\n${USER_NOT_REMOVED_LINE}` : message);
  }
}
