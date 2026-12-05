import type { EdgeErrorCode } from "@keylow/core/schemas";

/** An Edge Function refused the request because a rate limit was reached (HTTP 429). */
export class RateLimitedError extends Error {
  readonly retryAfterSeconds: number | undefined;

  constructor(message: string, retryAfterSeconds: number | undefined, cause: unknown) {
    super(message, { cause });
    this.name = "RateLimitedError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** An Edge Function answered with a typed error body (see `edgeErrorSchema` in core). */
export class EdgeFunctionError extends Error {
  readonly code: EdgeErrorCode;
  readonly status: number;

  constructor(message: string, code: EdgeErrorCode, status: number, cause: unknown) {
    super(message, { cause });
    this.name = "EdgeFunctionError";
    this.code = code;
    this.status = status;
  }
}

/** Open Food Facts has no product with this barcode, so there is nothing to turn into a food. */
export class OffProductNotFoundError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(`Open Food Facts has no product with the barcode ${code}`);
    this.name = "OffProductNotFoundError";
    this.code = code;
  }
}

/** A write found no live entry of the caller to change. Its message names no entry: an id is not worth logging. */
export class EntryNotFoundError extends Error {
  constructor() {
    super("The entry was not found");
    this.name = "EntryNotFoundError";
  }
}

/**
 * What went wrong with an Edge Function call, with no sentence in it: one of the ten codes an Edge
 * Function answers with, or `failed` when the failure was not a typed answer (no network, or a
 * body that was not an edge error). A screen turns a kind into words with `describeEdgeError`.
 */
export type EdgeErrorKind = EdgeErrorCode | "failed";

export function toEdgeErrorKind(error: Error): EdgeErrorKind {
  if (error instanceof RateLimitedError) {
    return "rate_limited";
  }

  return error instanceof EdgeFunctionError ? error.code : "failed";
}

/** The rules a routine write is refused by, as stable codes. The sentence for each is screen copy. */
export type RoutineRule = "active_routine";

/**
 * A routine write the database refused for a rule the screen can explain: today only archiving the
 * active routine, which the screen avoids by making another routine active first. The message names the
 * action and the rule and nothing from the routine, because routines are health data.
 */
export class RoutineRuleError extends Error {
  readonly rule: RoutineRule;

  constructor(action: string, rule: RoutineRule) {
    super(`Could not ${action} (${rule})`, { cause: { code: rule } });
    this.name = "RoutineRuleError";
    this.rule = rule;
  }
}

/** The rules an exercise write is refused by, as stable codes. The sentence for each is screen copy. */
export type ExerciseRule = "global_exercise";

/**
 * An exercise write the database refused for a rule the screen can explain: today only editing or
 * archiving an exercise of the library, which is no one's to change. The screen avoids it by offering
 * Edit and Archive on the user's own exercises only. The message names the action and the rule and
 * nothing from the exercise, because an exercise's name and muscles are health data.
 */
export class ExerciseRuleError extends Error {
  readonly rule: ExerciseRule;

  constructor(action: string, rule: ExerciseRule) {
    super(`Could not ${action} (${rule})`, { cause: { code: rule } });
    this.name = "ExerciseRuleError";
    this.rule = rule;
  }
}

/** The rules a favourite write is refused by, as stable codes. The sentence for each is screen copy. */
export type FavouriteRule = "favourite_limit";

/**
 * A favourite the database refused for a rule the screen can explain: today only the cap of 30 per
 * person. The message names the action and the rule and nothing else, because what a person
 * favourites is health data.
 */
export class FavouriteRuleError extends Error {
  readonly rule: FavouriteRule;

  constructor(action: string, rule: FavouriteRule) {
    super(`Could not ${action} (${rule})`, { cause: { code: rule } });
    this.name = "FavouriteRuleError";
    this.rule = rule;
  }
}

/** The step of building a routine from a goal that failed: reading what it needs, saving the week, or making it active. */
export type RoutineBuildStep = "read" | "save" | "activate";

/** The code a repo error carries as its cause, or null when the failure was not a database answer. */
function databaseCodeOf(cause: unknown): string | null {
  if (typeof cause !== "object" || cause === null || !("cause" in cause)) {
    return null;
  }
  const inner = cause.cause;
  return typeof inner === "object" &&
    inner !== null &&
    "code" in inner &&
    typeof inner.code === "string"
    ? inner.code
    : null;
}

/**
 * Building a routine from the stored goal failed. `step` says where, and `leftover` is true only when the
 * routine was saved, was not found active after the activation failed, and could not be archived either,
 * so it sits inactive under Routines (as an assistant built routine does). An archive the table refused
 * because the routine is active is not a leftover. When nothing could be read it can be true for a routine
 * that is in fact active, and the next build or a look at Routines settles it. The message holds the step,
 * the flag and the database code and nothing else, because a goal's answers and a routine's names are health data. The `cause` is
 * the repo's own error, which names the action and the code only.
 */
export class RoutineBuildError extends Error {
  readonly step: RoutineBuildStep;
  readonly leftover: boolean;
  readonly code: string | null;

  constructor(step: RoutineBuildStep, leftover: boolean, cause: unknown) {
    const code = databaseCodeOf(cause);
    super(
      `Could not build the routine from the goal (${step}${leftover ? ", left behind" : ""}, ${code ?? "no code"})`,
      { cause },
    );
    this.name = "RoutineBuildError";
    this.step = step;
    this.leftover = leftover;
    this.code = code;
  }
}
