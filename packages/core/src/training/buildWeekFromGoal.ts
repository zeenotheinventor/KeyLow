import { MAX_DAYS_PER_WEEK, MIN_DAYS_PER_WEEK } from "./bounds";
import { buildRoutineDraft } from "./buildRoutineDraft";
import { MUSCLE_IDS } from "./muscles";
import { pickExercises } from "./suggest/pickExercises";
import {
  createSuggestContext,
  creditOf,
  primaryMusclesOf,
  roundedTo,
  SETS_SCALE,
} from "./suggest/suggestContext";
import { DAYS_PER_WEEK, WEEK_BUILD_PARAMS_V3 } from "./weekBuildParams";
import { describeGoalDayName, describeGoalRoutineName } from "../copy/goalRoutine";

import type { BuildRoutineProblem, RoutineToBuild } from "./buildRoutineDraft";
import type { TrainingFocus } from "./enums";
import type { MuscleId } from "./muscles";
import type { RoutineDraft } from "./routineDraft";
import type { ExercisePreference } from "./suggest/suggestContext";
import type { SuggestExercise, SuggestState } from "./suggest/suggestTypes";
import type { DayKind, DaysPerWeek, SplitLean, WeekBuildParams } from "./weekBuildParams";
import type { TrainingGoalsRow } from "../schemas/training";

/*
 * A whole week of a routine from the goal answers (ADR 0005, Amendment 7). Pure under the rule of
 * ADR 0002: no model, no IO, no clock and no randomness, so the same goal and the same library, in any
 * order, give the same week on every device. Each day is picked by `pickExercises`, the pick behind a
 * suggestion, from a state with no heat and the sets the earlier days of the week already gave each
 * muscle, so the week balances itself. Under `WEEK_BUILD_PARAMS_V3` (Amendment 8) the best of a lead's
 * exercises is one no earlier day used, then the staple tier, then the order of a suggestion. A refusal
 * carries a code and positions and never an exercise name, a number of the goal or a muscle, because a
 * goal and a routine are health data.
 */

/** The stored goal row, which carries the `muscle_priority` every pick reads. It is never derived again. */
export type WeekGoal = Pick<
  TrainingGoalsRow,
  | "goal"
  | "focus"
  | "days_per_week"
  | "session_minutes"
  | "equipment"
  | "experience"
  | "muscle_priority"
>;

export type WeekSplit = Readonly<{ days: DaysPerWeek; lean: SplitLean }>;

export type BuiltWeekDay = Readonly<{
  kind: DayKind;
  /** The day found nothing to pick from the sets the week had given, so it was picked from a state of 0. */
  filledFresh: boolean;
}>;

export type BuiltWeek = Readonly<{
  ok: true;
  draft: RoutineDraft;
  split: WeekSplit;
  days: readonly BuiltWeekDay[];
}>;

export type WeekRefusal =
  | Readonly<{ reason: "no_equipment" }>
  | Readonly<{ reason: "no_exercises" }>
  | Readonly<{ reason: "day_without_exercises"; dayIndex: number; kind: DayKind }>
  | Readonly<{ reason: "draft_invalid"; problems: readonly BuildRoutineProblem[] }>;

export type WeekResult = BuiltWeek | Readonly<{ ok: false; refusal: WeekRefusal }>;

const HALF_OF_FOCUS: Readonly<Record<Exclude<TrainingFocus, "overall">, "upper" | "lower">> = {
  v_taper: "upper",
  chest: "upper",
  arms: "upper",
  glutes: "lower",
  legs: "lower",
};

/** Only the focus decides the lean, and `overall` is ignored. A mix of upper and lower is balanced. */
const leanOf = (focus: readonly TrainingFocus[]): SplitLean => {
  const halves = new Set(
    focus.flatMap((chosen) => (chosen === "overall" ? [] : [HALF_OF_FOCUS[chosen]])),
  );
  if (halves.has("upper") && !halves.has("lower")) {
    return "upper";
  }
  return halves.has("lower") && !halves.has("upper") ? "lower" : "balanced";
};

const isDaysPerWeek = (days: number): days is DaysPerWeek =>
  DAYS_PER_WEEK.some((each) => each === days);

/** The state every pick of the week reads: no heat, and the sets the week has given each muscle so far. */
const stateOf = (weekSets: ReadonlyMap<MuscleId, number>): SuggestState =>
  // Every id of the list is mapped, so the entries make the full record.
  Object.fromEntries(
    MUSCLE_IDS.map((muscle) => [muscle, { heat: 0, weeklySets: weekSets.get(muscle) ?? 0 }]),
  ) as SuggestState;

const UNRANKED_TIER = 3;
// More than the whole spread of the tiers, so a used exercise comes after every unused one.
const USED_PENALTY = UNRANKED_TIER;

type StapleOrder = NonNullable<WeekBuildParams["exerciseOrder"]>;

/** 1 or 2 for a staple, and 3 for an exercise that is not listed or has no `source_ref`. */
const tierOf = (order: StapleOrder, { source_ref }: SuggestExercise): number =>
  // Own properties only, so a source_ref like "constructor" is not read off the prototype.
  source_ref !== undefined && Object.hasOwn(order.stapleTiers, source_ref)
    ? (order.stapleTiers[source_ref] ?? UNRANKED_TIER)
    : UNRANKED_TIER;

/**
 * Lower is wanted first: an exercise no earlier day used comes before every used one, and within each
 * group tier 1 comes before tier 2 and before the unranked. Without `exerciseOrder` nothing is preferred.
 */
const preferenceOf = (
  order: WeekBuildParams["exerciseOrder"],
  usedIds: ReadonlySet<string>,
): ExercisePreference | undefined =>
  order === undefined
    ? undefined
    : (exercise) => (usedIds.has(exercise.id) ? USED_PENALTY : 0) + tierOf(order, exercise);

/**
 * The order of a day: compounds first, then isolations. Under `exerciseOrder` each group runs tier 1, then
 * tier 2, then unranked, and inside a tier in the order picked. Without it each group stays in the order
 * picked.
 */
const orderedForDay = (
  items: readonly SuggestExercise[],
  order: WeekBuildParams["exerciseOrder"],
): SuggestExercise[] => {
  const rankOf = (exercise: SuggestExercise): number =>
    order === undefined ? 0 : tierOf(order, exercise);
  const inGroup = (isCompound: boolean) =>
    items
      .filter((item) => (item.mechanic === "compound") === isCompound)
      // Array.prototype.sort is stable, so the order picked holds inside a tier.
      .sort((first, second) => rankOf(first) - rankOf(second));
  return [...inGroup(true), ...inGroup(false)];
};

type PickedExercise = Readonly<{ exercise: SuggestExercise; sets: number }>;

const pickDay = (
  goal: WeekGoal,
  pool: readonly SuggestExercise[],
  libraryById: ReadonlyMap<string, SuggestExercise>,
  weekSets: ReadonlyMap<MuscleId, number>,
  usedIds: ReadonlySet<string>,
  params: WeekBuildParams,
): PickedExercise[] => {
  const context = createSuggestContext(
    stateOf(weekSets),
    goal,
    pool,
    goal.equipment,
    params.suggest,
    preferenceOf(params.exerciseOrder, usedIds),
  );
  const picked = pickExercises(context, params.suggest, goal, {
    cap: params.suggest.maxExercises.fresh,
    exercises: 0,
    sets: 0,
    minutes: goal.session_minutes,
    taken: new Set(),
  });
  return picked.exercises.map(({ exercise_id, sets }) => {
    const exercise = libraryById.get(exercise_id);
    if (exercise === undefined) {
      throw new Error("A picked exercise must come from the library");
    }
    return { exercise, sets };
  });
};

const creditToWeek = (weekSets: Map<MuscleId, number>, day: readonly PickedExercise[]): void => {
  for (const { exercise, sets } of day) {
    for (const [muscle, weight] of creditOf(exercise.muscles)) {
      weekSets.set(muscle, roundedTo((weekSets.get(muscle) ?? 0) + weight * sets, SETS_SCALE));
    }
  }
};

const dayNameOf = (kinds: readonly DayKind[], dayIndex: number, kind: DayKind): string =>
  describeGoalDayName(
    kind,
    kinds.slice(0, dayIndex).filter((earlier) => earlier === kind).length,
    kinds.filter((each) => each === kind).length,
  );

/**
 * The week the goal answers ask for: the split by days a week and the lean of the focus, the weekdays
 * spread evenly, and each day's exercises picked in order, Monday first. The draft comes out of
 * `buildRoutineDraft` with the suggestion presets, so every set, rep and target RIR is the one a
 * suggestion gives. Throws a `RangeError` for a `days_per_week` outside 1 to 7, which a stored goal
 * cannot hold. Everything else a goal and a library can do is a refusal and never a throw.
 */
export const buildWeekFromGoal = (
  goal: WeekGoal,
  library: readonly SuggestExercise[],
  params: WeekBuildParams = WEEK_BUILD_PARAMS_V3,
): WeekResult => {
  const days = goal.days_per_week;
  if (!isDaysPerWeek(days)) {
    throw new RangeError(
      `days_per_week must be a whole number from ${MIN_DAYS_PER_WEEK} to ${MAX_DAYS_PER_WEEK}`,
    );
  }
  if (goal.equipment.length === 0) {
    return { ok: false, refusal: { reason: "no_equipment" } };
  }
  const usable = library.filter((exercise) => goal.equipment.includes(exercise.equipment));
  if (usable.length === 0) {
    return { ok: false, refusal: { reason: "no_exercises" } };
  }

  const split: WeekSplit = { days, lean: leanOf(goal.focus) };
  const kinds = params.splits[split.lean][days];
  const weekdays = params.weekdays[days];
  const libraryById = new Map(library.map((exercise) => [exercise.id, exercise]));
  const weekSets = new Map<MuscleId, number>();
  const usedIds = new Set<string>();
  const builtDays: BuiltWeekDay[] = [];
  const routineDays: RoutineToBuild["days"][number][] = [];

  for (const [dayIndex, kind] of kinds.entries()) {
    const muscles = new Set(params.dayMuscles[kind]);
    const pool = usable.filter((exercise) =>
      primaryMusclesOf(exercise.muscles).every((muscle) => muscles.has(muscle)),
    );
    let picked = pickDay(goal, pool, libraryById, weekSets, usedIds, params);
    const filledFresh = picked.length === 0;
    if (filledFresh) {
      picked = pickDay(goal, pool, libraryById, new Map(), usedIds, params);
    }
    if (picked.length === 0) {
      return { ok: false, refusal: { reason: "day_without_exercises", dayIndex, kind } };
    }
    creditToWeek(weekSets, picked);
    for (const { exercise } of picked) {
      usedIds.add(exercise.id);
    }
    builtDays.push({ kind, filledFresh });
    routineDays.push({
      name: dayNameOf(kinds, dayIndex, kind),
      // A weekday row shorter than the split row gives NaN, which the draft refuses as weekday_invalid,
      // so no day is ever left without a weekday.
      weekday: weekdays[dayIndex] ?? Number.NaN,
      exerciseIds: orderedForDay(
        picked.map(({ exercise }) => exercise),
        params.exerciseOrder,
      ).map(({ id }) => id),
    });
  }

  const built = buildRoutineDraft(
    { name: describeGoalRoutineName(split), days: routineDays },
    libraryById,
    goal,
    params.suggest.presets,
  );
  return built.ok
    ? { ok: true, draft: built.draft, split, days: builtDays }
    : { ok: false, refusal: { reason: "draft_invalid", problems: built.problems } };
};
