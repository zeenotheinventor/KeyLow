import type { DayKind, DaysPerWeek, SplitLean } from "../training/weekBuildParams";

/*
 * The names of a routine built from the goal answers and of its days (ADR 0005, Amendment 7). They are
 * screen copy that Zee may change on the canvas of KEY-1142.
 */

/** What each day kind is called. */
export const GOAL_DAY_NAMES: Readonly<Record<DayKind, string>> = {
  full_body: "Full body",
  upper: "Upper",
  lower: "Lower",
  push: "Push",
  pull: "Pull",
  legs: "Legs",
};

/**
 * The name of a day. A kind that appears once has its plain name. A kind that appears more than once gets
 * A, B and so on in order of appearance: `occurrence` is this day's place among the days of its kind, from
 * 0, and `occurrences` is how many days have that kind.
 */
export const describeGoalDayName = (
  kind: DayKind,
  occurrence: number,
  occurrences: number,
): string =>
  occurrences > 1
    ? `${GOAL_DAY_NAMES[kind]} ${String.fromCharCode("A".charCodeAt(0) + occurrence)}`
    : GOAL_DAY_NAMES[kind];

const BALANCED_NAMES: Readonly<Record<DaysPerWeek, string>> = {
  1: "Full body",
  2: "Full body",
  3: "Upper lower and full body",
  4: "Upper lower",
  5: "Upper lower and push pull legs",
  6: "Push pull legs",
  7: "Push pull legs and full body",
};

/**
 * What each split is called, short enough to sit in a line of a screen: no comma and no day count. Only 3
 * days differ by lean. Two splits may share a name, because no rule makes a routine name unique.
 */
const ROUTINE_NAMES: Readonly<Record<SplitLean, Readonly<Record<DaysPerWeek, string>>>> = {
  balanced: BALANCED_NAMES,
  upper: { ...BALANCED_NAMES, 3: "Upper lower" },
  lower: { ...BALANCED_NAMES, 3: "Lower upper" },
};

/** The name of the routine: what the split is made of. */
export const describeGoalRoutineName = ({
  days,
  lean,
}: Readonly<{ days: DaysPerWeek; lean: SplitLean }>): string => ROUTINE_NAMES[lean][days];
