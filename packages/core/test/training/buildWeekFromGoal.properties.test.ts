import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { SHARED_MUSCLE_LIBRARY, WEEK_LIBRARY } from "./weekLibrary";
import {
  buildWeekFromGoal,
  deriveMusclePriority,
  estimateSessionMinutes,
  EXERCISE_MECHANICS,
  exerciseTargetFor,
  GOAL_PRESETS_V1,
  routineFingerprint,
  SESSION_TIME_PARAMS_V1,
  TRAINING_FOCUSES,
  TRAINING_GOALS,
  EXPERIENCE_LEVELS,
} from "../../src/training";

import type { DayKind, Equipment, MuscleId, WeekGoal } from "../../src/training";

/*
 * Properties of `buildWeekFromGoal` over goals, experience, days a week, session minutes, equipment lists
 * and focus lists (KEY-1144, acceptance criteria 1 to 5). The seed and the run count are fixed, so a run
 * is the same on every machine and a failing case replays.
 */

const RUNS = { numRuns: 300, seed: 20261205 };

// The upper and lower body muscle lists are written out here, so the property does not read the params.
const NEVER_LEAD: MuscleId[] = ["abs", "obliques", "neck"];
const UPPER: MuscleId[] = [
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
];
const LOWER: MuscleId[] = [
  "lower_back",
  "glute_max",
  "glute_med",
  "quads",
  "hamstrings",
  "adductors",
  "calves",
  "tibialis",
];
const MUSCLES_OF_KIND: Record<Exclude<DayKind, "full_body">, readonly MuscleId[]> = {
  upper: [...UPPER, ...NEVER_LEAD],
  lower: [...LOWER, ...NEVER_LEAD],
  push: ["chest_upper", "chest_lower", "delt_front", "delt_side", "triceps", ...NEVER_LEAD],
  pull: ["lats", "traps_upper", "traps_mid", "delt_rear", "biceps", "forearms", ...NEVER_LEAD],
  legs: [...LOWER, ...NEVER_LEAD],
};

const WEEKDAYS_OF_DAYS: Record<number, readonly number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 5],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

const equipmentLists: Equipment[][] = [
  ["barbell", "dumbbell"],
  ["barbell", "dumbbell", "ez_bar"],
  ["dumbbell"],
  ["barbell"],
  ["ez_bar"],
  ["band"],
  [],
];

const goals = fc
  .record({
    goal: fc.constantFrom(...TRAINING_GOALS),
    experience: fc.constantFrom(...EXPERIENCE_LEVELS),
    days_per_week: fc.integer({ min: 1, max: 7 }),
    session_minutes: fc.constantFrom(15, 45, 90, 180),
    equipment: fc.constantFrom(...equipmentLists),
    focus: fc.subarray([...TRAINING_FOCUSES]),
  })
  .map((answers): WeekGoal => ({
    ...answers,
    muscle_priority: deriveMusclePriority(answers, GOAL_PRESETS_V1),
  }));

const mechanicOf = (id: string): (typeof EXERCISE_MECHANICS)[number] | undefined =>
  WEEK_LIBRARY.find((exercise) => exercise.id === id)?.mechanic;

describe("buildWeekFromGoal properties", () => {
  it("should give the days, weekdays, exercises and numbers of the criteria, or a typed refusal", () => {
    const outcomes = { built: 0, refused: 0 };
    fc.assert(
      fc.property(goals, (goal) => {
        const result = buildWeekFromGoal(goal, WEEK_LIBRARY);
        if (!result.ok) {
          outcomes.refused += 1;
          expect(["no_equipment", "no_exercises", "day_without_exercises"]).toContain(
            result.refusal.reason,
          );
          return;
        }
        outcomes.built += 1;
        const { draft, days } = result;
        expect(draft.days).toHaveLength(goal.days_per_week);
        expect(days).toHaveLength(goal.days_per_week);
        expect(draft.days.map((day) => day.weekday)).toStrictEqual(
          WEEKDAYS_OF_DAYS[goal.days_per_week],
        );
        draft.days.forEach((day, dayIndex) => {
          const kind = days[dayIndex]?.kind;
          const ids = day.exercises.map((exercise) => exercise.exercise_id);
          expect(day.exercises.length).toBeGreaterThan(0);
          expect(ids.length).toBeLessThanOrEqual(8);
          expect(new Set(ids).size).toBe(ids.length);
          const mechanics = ids.map(mechanicOf);
          expect(
            mechanics.indexOf("isolation") === -1 ||
              mechanics.lastIndexOf("compound") < mechanics.indexOf("isolation"),
          ).toBe(true);
          const sets = day.exercises.reduce((total, exercise) => total + exercise.target_sets, 0);
          expect(
            estimateSessionMinutes({ exercises: ids.length, sets }, SESSION_TIME_PARAMS_V1),
          ).toBeLessThanOrEqual(goal.session_minutes);
          for (const exercise of day.exercises) {
            const source = WEEK_LIBRARY.find((each) => each.id === exercise.exercise_id);
            expect(source).toBeDefined();
            expect(goal.equipment).toContain(source?.equipment);
            const allowed =
              kind === "full_body" || kind === undefined ? undefined : MUSCLES_OF_KIND[kind];
            for (const entry of source?.muscles ?? []) {
              if (entry.role === "primary" && allowed !== undefined) {
                expect(allowed).toContain(entry.muscle_id);
              }
            }
            const target = exerciseTargetFor(
              {
                goal: goal.goal,
                experience: goal.experience,
                mechanic: source?.mechanic ?? "compound",
              },
              GOAL_PRESETS_V1,
            );
            expect([
              exercise.target_sets,
              exercise.rep_min,
              exercise.rep_max,
              exercise.target_rir,
            ]).toStrictEqual([target.sets, target.repMin, target.repMax, target.targetRir]);
          }
        });
      }),
      RUNS,
    );

    // Both outcomes come up, so the property is not passing on one of them alone.
    expect(outcomes.built).toBeGreaterThan(0);
    expect(outcomes.refused).toBeGreaterThan(0);
  });

  it("should give a deep equal week, and the same fingerprint, however the library is ordered", () => {
    fc.assert(
      fc.property(
        goals,
        fc.shuffledSubarray([...WEEK_LIBRARY], {
          minLength: WEEK_LIBRARY.length,
          maxLength: WEEK_LIBRARY.length,
        }),
        (goal, shuffled) => {
          const original = buildWeekFromGoal(goal, WEEK_LIBRARY);
          const reordered = buildWeekFromGoal(goal, shuffled);

          expect(reordered).toStrictEqual(original);
          if (original.ok && reordered.ok) {
            expect(routineFingerprint(reordered.draft)).toBe(routineFingerprint(original.draft));
          }
        },
      ),
      RUNS,
    );
  });

  it("should give a deep equal week with the shared muscle library in any order", () => {
    fc.assert(
      fc.property(
        goals,
        fc.shuffledSubarray([...SHARED_MUSCLE_LIBRARY], { minLength: 3, maxLength: 3 }),
        (goal, shuffled) => {
          expect(buildWeekFromGoal(goal, shuffled)).toStrictEqual(
            buildWeekFromGoal(goal, SHARED_MUSCLE_LIBRARY),
          );
        },
      ),
      RUNS,
    );
  });
});
