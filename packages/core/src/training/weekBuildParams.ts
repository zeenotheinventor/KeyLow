import { MUSCLE_IDS } from "./muscles";
import { TRAINING_PARAMS_VERSION_V2 } from "./params";
import { STAPLE_TIERS_V1 } from "./stapleExercises";
import { SUGGEST_PARAMS_V2 } from "./suggest/suggestParams";

import type { MuscleId } from "./muscles";
import type { StapleTier } from "./stapleExercises";
import type { SuggestParams } from "./suggest/suggestParams";

/*
 * The tables behind a week built from the goal answers (ADR 0005, Amendment 7): which muscles a day kind
 * holds, the split for each number of days and lean, and the weekdays. Like `SUGGEST_PARAMS_V2` they sit
 * in their own object, so the presets, the heat model and the session length keep their own pinned
 * objects. No row records which week params built a routine, so a change to any value is a new object
 * (`WEEK_BUILD_PARAMS_V3`) and needs no migration.
 */

export const DAY_KINDS = ["full_body", "upper", "lower", "push", "pull", "legs"] as const;

export type DayKind = (typeof DAY_KINDS)[number];

export const SPLIT_LEANS = ["balanced", "upper", "lower"] as const;

/** Which half of the body a 3 day split gives two days to. The focus of the goal decides it. */
export type SplitLean = (typeof SPLIT_LEANS)[number];

export const DAYS_PER_WEEK = [1, 2, 3, 4, 5, 6, 7] as const;

export type DaysPerWeek = (typeof DAYS_PER_WEEK)[number];

export type WeekBuildParams = Readonly<{
  version: typeof TRAINING_PARAMS_VERSION_V2;
  /** The numbers every pick of the week is made with, so a built week cannot drift from a suggestion. */
  suggest: SuggestParams;
  /** An exercise fits a day when every one of its primary muscles is in the day's muscles. */
  dayMuscles: Readonly<Record<DayKind, readonly MuscleId[]>>;
  /** The kinds of the days, in weekday order, by lean and days a week. */
  splits: Readonly<Record<SplitLean, Readonly<Record<DaysPerWeek, readonly DayKind[]>>>>;
  /** The weekdays of the days, 0 Monday to 6 Sunday, by days a week, spread evenly. */
  weekdays: Readonly<Record<DaysPerWeek, readonly number[]>>;
  /**
   * How the best of a lead muscle's exercises is chosen (Amendment 8): one no earlier day of the week
   * used, then the staple tier of its `source_ref`, then the order of a suggestion. Left out, only the
   * order of a suggestion applies, as in `WEEK_BUILD_PARAMS_V2`.
   */
  exerciseOrder?: Readonly<{ stapleTiers: Readonly<Record<string, StapleTier>> }>;
}>;

// Every preset gives these 0 priority, so they never lead a pick. Listing them on every day keeps an
// exercise like a front squat (quads and abs as primary muscles) eligible.
const NEVER_LEAD: readonly MuscleId[] = ["abs", "obliques", "neck"];

const LOWER_MUSCLES: readonly MuscleId[] = [
  "lower_back",
  "glute_max",
  "glute_med",
  "quads",
  "hamstrings",
  "adductors",
  "calves",
  "tibialis",
  ...NEVER_LEAD,
];

const BALANCED_SPLITS: Readonly<Record<DaysPerWeek, readonly DayKind[]>> = {
  1: ["full_body"],
  2: ["full_body", "full_body"],
  3: ["upper", "lower", "full_body"],
  4: ["upper", "lower", "upper", "lower"],
  5: ["upper", "lower", "push", "pull", "legs"],
  6: ["push", "pull", "legs", "push", "pull", "legs"],
  7: ["push", "pull", "legs", "push", "pull", "legs", "full_body"],
};

/** The 22 muscles split two ways: upper and lower, and push, pull and legs. */
export const WEEK_BUILD_PARAMS_V2: WeekBuildParams = {
  version: TRAINING_PARAMS_VERSION_V2,
  suggest: SUGGEST_PARAMS_V2,
  dayMuscles: {
    full_body: MUSCLE_IDS,
    upper: [
      "chest_upper",
      "chest_lower",
      "delt_front",
      "delt_side",
      "delt_rear",
      "lats",
      "traps_upper",
      "traps_mid",
      "biceps",
      "triceps",
      "forearms",
      ...NEVER_LEAD,
    ],
    lower: LOWER_MUSCLES,
    push: ["chest_upper", "chest_lower", "delt_front", "delt_side", "triceps", ...NEVER_LEAD],
    pull: ["lats", "traps_upper", "traps_mid", "delt_rear", "biceps", "forearms", ...NEVER_LEAD],
    legs: LOWER_MUSCLES,
  },
  splits: {
    balanced: BALANCED_SPLITS,
    upper: { ...BALANCED_SPLITS, 3: ["upper", "lower", "upper"] },
    lower: { ...BALANCED_SPLITS, 3: ["lower", "upper", "lower"] },
  },
  weekdays: {
    1: [0],
    2: [0, 3],
    3: [0, 2, 4],
    4: [0, 1, 3, 5],
    5: [0, 1, 2, 4, 5],
    6: [0, 1, 2, 3, 4, 5],
    7: [0, 1, 2, 3, 4, 5, 6],
  },
};

/** Version 2 with the order of Amendment 8: an exercise not yet used in the week, then the staple tiers. */
export const WEEK_BUILD_PARAMS_V3: WeekBuildParams = {
  ...WEEK_BUILD_PARAMS_V2,
  exerciseOrder: { stapleTiers: STAPLE_TIERS_V1 },
};
