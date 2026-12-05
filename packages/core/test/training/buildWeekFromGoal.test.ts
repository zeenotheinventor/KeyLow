import { describe, expect, it } from "vitest";

import {
  CREDIT_CHAIN_LIBRARY,
  EZ_BAR_EXERCISES,
  SHARED_MUSCLE_LIBRARY,
  WEEK_LIBRARY,
} from "./weekLibrary";
import {
  buildWeekFromGoal,
  deriveMusclePriority,
  estimateSessionMinutes,
  exerciseTargetFor,
  GOAL_PRESETS_V1,
  routineFingerprint,
  SESSION_TIME_PARAMS_V1,
  WEEK_BUILD_PARAMS_V2,
} from "../../src/training";

import type {
  BuiltWeek,
  DayKind,
  Equipment,
  SplitLean,
  SuggestExercise,
  TrainingFocus,
  WeekBuildParams,
  WeekGoal,
} from "../../src/training";

/*
 * `buildWeekFromGoal` on the hand-written library of `weekLibrary.ts`. Every table of KEY-1144 is a
 * literal here, so changing a constant of the builder alone turns a test red.
 */

const goalOf = (overrides: Partial<WeekGoal> = {}): WeekGoal => {
  const base = {
    goal: "aesthetic" as const,
    focus: [] as TrainingFocus[],
    days_per_week: 4,
    session_minutes: 90,
    equipment: ["barbell", "dumbbell"] as Equipment[],
    experience: "intermediate" as const,
  };
  const merged = { ...base, ...overrides };
  return {
    ...merged,
    muscle_priority: deriveMusclePriority(merged, GOAL_PRESETS_V1),
    ...overrides,
  };
};

const builtWeek = (
  goal: WeekGoal,
  library: readonly SuggestExercise[] = WEEK_LIBRARY,
): BuiltWeek => {
  const result = buildWeekFromGoal(goal, library);
  if (!result.ok) {
    throw new Error("The week should have been built");
  }
  return result;
};

const nameOf = (id: string): string => {
  const found = WEEK_LIBRARY.find((exercise) => exercise.id === id);
  if (found === undefined) {
    throw new Error("The id should be in the library");
  }
  return found.name;
};

describe("buildWeekFromGoal", () => {
  describe("the split, weekdays and names, by days a week and lean", () => {
    type Row = {
      label: string;
      days: number;
      focus: TrainingFocus[];
      kinds: DayKind[];
      dayNames: string[];
      weekdays: number[];
      routineName: string;
    };
    const rows: Row[] = [
      {
        label: "row 1 of the split table",
        days: 1,
        focus: [],
        kinds: ["full_body"],
        dayNames: ["Full body"],
        weekdays: [0],
        routineName: "Full body, 1 day a week",
      },
      {
        label: "row 2 of the split table",
        days: 2,
        focus: [],
        kinds: ["full_body", "full_body"],
        dayNames: ["Full body A", "Full body B"],
        weekdays: [0, 3],
        routineName: "Full body, 2 days a week",
      },
      {
        label: "row 3 of the split table",
        days: 3,
        focus: [],
        kinds: ["upper", "lower", "full_body"],
        dayNames: ["Upper", "Lower", "Full body"],
        weekdays: [0, 2, 4],
        routineName: "Upper, lower and full body, 3 days a week",
      },
      {
        label: "row 4 of the split table",
        days: 3,
        focus: ["chest"],
        kinds: ["upper", "lower", "upper"],
        dayNames: ["Upper A", "Lower", "Upper B"],
        weekdays: [0, 2, 4],
        routineName: "Upper and lower, 3 days a week",
      },
      {
        label: "row 5 of the split table",
        days: 3,
        focus: ["glutes"],
        kinds: ["lower", "upper", "lower"],
        dayNames: ["Lower A", "Upper", "Lower B"],
        weekdays: [0, 2, 4],
        routineName: "Lower and upper, 3 days a week",
      },
      {
        label: "row 6 of the split table",
        days: 4,
        focus: [],
        kinds: ["upper", "lower", "upper", "lower"],
        dayNames: ["Upper A", "Lower A", "Upper B", "Lower B"],
        weekdays: [0, 1, 3, 5],
        routineName: "Upper and lower, 4 days a week",
      },
      {
        label: "row 7 of the split table",
        days: 5,
        focus: [],
        kinds: ["upper", "lower", "push", "pull", "legs"],
        dayNames: ["Upper", "Lower", "Push", "Pull", "Legs"],
        weekdays: [0, 1, 2, 4, 5],
        routineName: "Upper, lower, push, pull and legs, 5 days a week",
      },
      {
        label: "row 8 of the split table",
        days: 6,
        focus: [],
        kinds: ["push", "pull", "legs", "push", "pull", "legs"],
        dayNames: ["Push A", "Pull A", "Legs A", "Push B", "Pull B", "Legs B"],
        weekdays: [0, 1, 2, 3, 4, 5],
        routineName: "Push, pull and legs, 6 days a week",
      },
      {
        label: "row 9 of the split table",
        days: 7,
        focus: [],
        kinds: ["push", "pull", "legs", "push", "pull", "legs", "full_body"],
        dayNames: ["Push A", "Pull A", "Legs A", "Push B", "Pull B", "Legs B", "Full body"],
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        routineName: "Push, pull, legs and full body, 7 days a week",
      },
    ];

    it.each(rows)(
      "should give $label its kinds, names and weekdays",
      ({ days, focus, kinds, dayNames, weekdays, routineName }) => {
        const week = builtWeek(goalOf({ days_per_week: days, focus }));

        expect(week.days.map((day) => day.kind)).toStrictEqual(kinds);
        expect(week.draft.days.map((day) => day.name)).toStrictEqual(dayNames);
        expect(week.draft.days.map((day) => day.weekday)).toStrictEqual(weekdays);
        expect(week.draft.name).toBe(routineName);
        expect(week.split.days).toBe(days);
      },
    );

    it.each(rows.filter((row) => row.days !== 3 && row.days !== 2))(
      "should give $label the same split with an upper or a lower lean",
      ({ days, kinds }) => {
        for (const focus of [["chest"], ["glutes"]] as TrainingFocus[][]) {
          const week = builtWeek(goalOf({ days_per_week: days, focus }));

          expect(week.days.map((day) => day.kind)).toStrictEqual(kinds);
        }
      },
    );

    it("should give the draft no day without a weekday", () => {
      for (const days of [1, 2, 3, 4, 5, 6, 7]) {
        const week = builtWeek(goalOf({ days_per_week: days }));

        expect(week.draft.days.every((day) => day.weekday !== null)).toBe(true);
      }
    });

    it("should hold the weekdays and kinds of the params it was given", () => {
      const params: WeekBuildParams = {
        ...WEEK_BUILD_PARAMS_V2,
        weekdays: { ...WEEK_BUILD_PARAMS_V2.weekdays, 2: [1, 6] },
        splits: {
          ...WEEK_BUILD_PARAMS_V2.splits,
          balanced: { ...WEEK_BUILD_PARAMS_V2.splits.balanced, 2: ["upper", "lower"] },
        },
      };

      const result = buildWeekFromGoal(goalOf({ days_per_week: 2 }), WEEK_LIBRARY, params);

      expect(result.ok && result.draft.days.map((day) => day.weekday)).toStrictEqual([1, 6]);
      expect(result.ok && result.days.map((day) => day.kind)).toStrictEqual(["upper", "lower"]);
    });
  });

  describe("a weekday row shorter than its split row", () => {
    it("should refuse the week and leave no day without a weekday", () => {
      const params: WeekBuildParams = {
        ...WEEK_BUILD_PARAMS_V2,
        weekdays: { ...WEEK_BUILD_PARAMS_V2.weekdays, 2: [0] },
      };

      const result = buildWeekFromGoal(goalOf({ days_per_week: 2 }), WEEK_LIBRARY, params);

      expect(result).toStrictEqual({
        ok: false,
        refusal: {
          reason: "draft_invalid",
          problems: [{ path: ["days", 1, "weekday"], rule: "weekday_invalid" }],
        },
      });
    });
  });

  describe("the lean of the focus", () => {
    const leanCases: { focus: TrainingFocus[]; lean: SplitLean }[] = [
      { focus: [], lean: "balanced" },
      { focus: ["overall"], lean: "balanced" },
      { focus: ["chest"], lean: "upper" },
      { focus: ["v_taper"], lean: "upper" },
      { focus: ["arms"], lean: "upper" },
      { focus: ["v_taper", "chest", "arms"], lean: "upper" },
      { focus: ["overall", "chest"], lean: "upper" },
      { focus: ["glutes"], lean: "lower" },
      { focus: ["legs"], lean: "lower" },
      { focus: ["glutes", "legs"], lean: "lower" },
      { focus: ["overall", "legs"], lean: "lower" },
      { focus: ["chest", "legs"], lean: "balanced" },
      { focus: ["glutes", "arms"], lean: "balanced" },
      { focus: ["overall", "chest", "glutes"], lean: "balanced" },
    ];

    it.each(leanCases)("should give focus case $# a $lean lean", ({ focus, lean }) => {
      const week = builtWeek(goalOf({ days_per_week: 3, focus: [...focus] }));

      expect(week.split).toStrictEqual({ days: 3, lean });
    });
  });

  describe("the exercises of a day", () => {
    it("should give an upper day only exercises whose primary muscles are all upper body", () => {
      const week = builtWeek(goalOf({ days_per_week: 4 }));

      const upperNames = week.draft.days[0]?.exercises.map((exercise) =>
        nameOf(exercise.exercise_id),
      );

      expect(upperNames).not.toContain("Barbell Deadlift");
      expect(upperNames).not.toContain("Dumbbell Thruster");
      expect(upperNames).not.toContain("Barbell Back Squat");
    });

    it("should give a lower day only exercises whose primary muscles are all lower body", () => {
      const week = builtWeek(goalOf({ days_per_week: 4 }));

      const lowerNames = week.draft.days[1]?.exercises.map((exercise) =>
        nameOf(exercise.exercise_id),
      );

      expect(lowerNames).not.toContain("Barbell Bench Press");
      expect(lowerNames).not.toContain("Barbell Curl");
      expect(lowerNames).not.toContain("Dumbbell Thruster");
    });

    it("should let a full body day hold an exercise that spans the upper and lower body", () => {
      const week = builtWeek(
        goalOf({ days_per_week: 1, equipment: ["dumbbell"], experience: "advanced" }),
        [WEEK_LIBRARY.find((exercise) => exercise.name === "Dumbbell Thruster")].flatMap(
          (found) => found ?? [],
        ),
      );

      expect(
        week.draft.days[0]?.exercises.map((exercise) => nameOf(exercise.exercise_id)),
      ).toStrictEqual(["Dumbbell Thruster"]);
    });

    it("should keep an exercise with abs among its primary muscles on a lower body day", () => {
      const library = WEEK_LIBRARY.filter(
        (exercise) =>
          exercise.name === "Barbell Front Squat" || exercise.name === "Barbell Bench Press",
      );

      const week = builtWeek(goalOf({ days_per_week: 4, equipment: ["barbell"] }), library);

      expect(
        week.draft.days[1]?.exercises.map((exercise) => nameOf(exercise.exercise_id)),
      ).toStrictEqual(["Barbell Front Squat"]);
    });

    it("should use only equipment the goal names", () => {
      const week = builtWeek(goalOf({ days_per_week: 7, equipment: ["dumbbell"] }));
      const equipmentOf = (id: string): Equipment | undefined =>
        WEEK_LIBRARY.find((exercise) => exercise.id === id)?.equipment;

      const everyId = week.draft.days.flatMap((day) =>
        day.exercises.map((exercise) => exercise.exercise_id),
      );

      expect(everyId.length).toBeGreaterThan(0);
      expect(new Set(everyId.map(equipmentOf))).toStrictEqual(new Set(["dumbbell"]));
    });

    it("should hold at most 8 exercises a day", () => {
      const week = builtWeek(
        goalOf({ days_per_week: 1, session_minutes: 180, experience: "beginner" }),
      );

      expect(week.draft.days[0]?.exercises).toHaveLength(8);
    });

    it("should stop a day before it reads longer than the session minutes", () => {
      const week = builtWeek(
        goalOf({ days_per_week: 1, session_minutes: 15, experience: "beginner" }),
      );

      // Two exercises of two sets read 15 minutes, and a third would read 20.
      expect(week.draft.days[0]?.exercises).toHaveLength(2);
    });

    it("should hold no exercise twice in a day", () => {
      const week = builtWeek(goalOf({ days_per_week: 7, session_minutes: 180 }));

      for (const day of week.draft.days) {
        const ids = day.exercises.map((exercise) => exercise.exercise_id);

        expect(new Set(ids).size).toBe(ids.length);
      }
    });

    it("should put compounds before isolations", () => {
      const week = builtWeek(goalOf({ days_per_week: 6, session_minutes: 180 }));
      const mechanicOf = (id: string): string | undefined =>
        WEEK_LIBRARY.find((exercise) => exercise.id === id)?.mechanic;

      for (const day of week.draft.days) {
        const mechanics = day.exercises.map((exercise) => mechanicOf(exercise.exercise_id));
        const lastCompound = mechanics.lastIndexOf("compound");
        const firstIsolation = mechanics.indexOf("isolation");

        expect(firstIsolation === -1 || lastCompound < firstIsolation).toBe(true);
      }
    });

    it("should let the same exercise appear on two days of the week", () => {
      const week = builtWeek(goalOf({ days_per_week: 2, experience: "beginner" }));
      const [first, second] = week.draft.days.map((day) =>
        day.exercises.map((exercise) => exercise.exercise_id),
      );

      expect(first?.filter((id) => second?.includes(id))).not.toHaveLength(0);
    });

    it("should read the stored muscle priority and not derive it again", () => {
      const calvesOnly = goalOf({
        days_per_week: 1,
        muscle_priority: { calves: 3 },
      });

      const week = builtWeek(calvesOnly);

      expect(
        week.draft.days[0]?.exercises.map((exercise) => nameOf(exercise.exercise_id)),
      ).toStrictEqual(["Barbell Calf Raise"]);
    });
  });

  describe("the numbers of an exercise", () => {
    it("should give each exercise the sets, reps and target RIR the goal presets give a suggestion", () => {
      const week = builtWeek(
        goalOf({ days_per_week: 2, goal: "strength", experience: "advanced" }),
      );

      // A compound for an advanced strength goal: 4 sets of 3 to 5 reps, 2 in reserve.
      expect(week.draft.days[0]?.exercises[0]).toMatchObject({
        target_sets: 4,
        rep_min: 3,
        rep_max: 5,
        target_rir: 2,
      });
      for (const day of week.draft.days) {
        for (const exercise of day.exercises) {
          const mechanic = WEEK_LIBRARY.find((each) => each.id === exercise.exercise_id)?.mechanic;
          const target = exerciseTargetFor(
            { goal: "strength", experience: "advanced", mechanic: mechanic ?? "compound" },
            GOAL_PRESETS_V1,
          );

          expect([
            exercise.target_sets,
            exercise.rep_min,
            exercise.rep_max,
            exercise.target_rir,
          ]).toStrictEqual([target.sets, target.repMin, target.repMax, target.targetRir]);
        }
      }
    });

    it("should keep every day within the session minutes", () => {
      const week = builtWeek(goalOf({ days_per_week: 6, session_minutes: 45 }));

      for (const day of week.draft.days) {
        const sets = day.exercises.reduce((total, exercise) => total + exercise.target_sets, 0);

        expect(
          estimateSessionMinutes({ exercises: day.exercises.length, sets }, SESSION_TIME_PARAMS_V1),
        ).toBeLessThanOrEqual(45);
      }
    });
  });

  describe("balance across the week", () => {
    it("should credit the sets of earlier days, so a later day takes up muscles the earlier ones left", () => {
      const week = builtWeek(goalOf({ days_per_week: 4, session_minutes: 45 }));
      const [firstUpper, , secondUpper] = week.draft.days.map((day) =>
        day.exercises.map((exercise) => exercise.exercise_id),
      );

      expect(secondUpper).not.toStrictEqual(firstUpper);
    });

    it("should fill a day whose muscles the earlier days took to 10 sets with a fresh pick", () => {
      const week = builtWeek(
        goalOf({
          days_per_week: 2,
          equipment: ["dumbbell"],
          experience: "advanced",
          muscle_priority: { biceps: 2, triceps: 2, calves: 2 },
        }),
        SHARED_MUSCLE_LIBRARY,
      );

      expect(week.days).toStrictEqual([
        { kind: "full_body", filledFresh: false },
        { kind: "full_body", filledFresh: true },
      ]);
      expect(week.draft.days[1]?.exercises).toHaveLength(3);
    });

    it("should count the sets of a fresh pick towards the week, so a later day does not take up what they covered", () => {
      const week = builtWeek(
        goalOf({
          days_per_week: 3,
          equipment: ["dumbbell"],
          experience: "advanced",
          muscle_priority: { biceps: 2, triceps: 2, lats: 2, quads: 2, calves: 2 },
        }),
        CREDIT_CHAIN_LIBRARY,
      );

      expect(week.days).toStrictEqual([
        { kind: "upper", filledFresh: false },
        { kind: "lower", filledFresh: true },
        { kind: "full_body", filledFresh: false },
      ]);
      // The fresh lower day took lats to 12 sets, so the full body day leaves lats out.
      expect(week.draft.days[2]?.exercises.map((exercise) => exercise.exercise_id)).toStrictEqual([
        "00000002-0000-4000-8000-000000000051",
        "00000002-0000-4000-8000-000000000052",
      ]);
    });

    it("should not call a pick fresh when the day found something to take up", () => {
      const week = builtWeek(goalOf({ days_per_week: 4 }));

      expect(week.days.map((day) => day.filledFresh)).toStrictEqual([false, false, false, false]);
    });
  });

  describe("determinism", () => {
    it("should give a deep equal week on two runs", () => {
      const goal = goalOf({ days_per_week: 5, focus: ["arms", "chest"] });

      expect(buildWeekFromGoal(goal, WEEK_LIBRARY)).toStrictEqual(
        buildWeekFromGoal(goal, WEEK_LIBRARY),
      );
    });

    it("should give the same fingerprint on two runs, for the Undo that compares them", () => {
      const goal = goalOf({ days_per_week: 6 });

      expect(routineFingerprint(builtWeek(goal).draft)).toBe(
        routineFingerprint(builtWeek(goal).draft),
      );
    });

    it("should give the same week when the library is reversed", () => {
      const goal = goalOf({ days_per_week: 5 });

      expect(buildWeekFromGoal(goal, [...WEEK_LIBRARY].reverse())).toStrictEqual(
        buildWeekFromGoal(goal, WEEK_LIBRARY),
      );
    });

    it("should leave the goal and the library as they were", () => {
      const goal = goalOf({ days_per_week: 4, focus: ["chest"] });
      const goalBefore = structuredClone(goal);
      const libraryBefore = structuredClone(WEEK_LIBRARY);

      buildWeekFromGoal(goal, WEEK_LIBRARY);

      expect(goal).toStrictEqual(goalBefore);
      expect(WEEK_LIBRARY).toStrictEqual(libraryBefore);
    });
  });

  describe("days_per_week out of range", () => {
    it.each([0, 8, -1, 2.5, Number.NaN])("should throw a RangeError for case %#", (days) => {
      expect(() => buildWeekFromGoal(goalOf({ days_per_week: days }), WEEK_LIBRARY)).toThrow(
        RangeError,
      );
    });

    it("should state the rule and never the value", () => {
      expect(() => buildWeekFromGoal(goalOf({ days_per_week: 9 }), WEEK_LIBRARY)).toThrow(
        "days_per_week must be a whole number from 1 to 7",
      );
    });
  });

  describe("refusals", () => {
    const names = WEEK_LIBRARY.map((exercise) => exercise.name);

    it("should refuse a goal with no equipment, before it looks at the library", () => {
      const result = buildWeekFromGoal(goalOf({ equipment: [] }), []);

      expect(result).toStrictEqual({ ok: false, refusal: { reason: "no_equipment" } });
    });

    it("should refuse when no exercise of the library uses the goal's equipment", () => {
      const result = buildWeekFromGoal(goalOf({ equipment: ["band"] }), WEEK_LIBRARY);

      expect(result).toStrictEqual({ ok: false, refusal: { reason: "no_exercises" } });
    });

    it("should refuse a library that is empty", () => {
      const result = buildWeekFromGoal(goalOf(), []);

      expect(result).toStrictEqual({ ok: false, refusal: { reason: "no_exercises" } });
    });

    it("should name the day and its kind when a day is empty even after the fresh pick", () => {
      const result = buildWeekFromGoal(
        goalOf({ days_per_week: 4, equipment: ["ez_bar"] }),
        EZ_BAR_EXERCISES,
      );

      expect(result).toStrictEqual({
        ok: false,
        refusal: { reason: "day_without_exercises", dayIndex: 1, kind: "lower" },
      });
    });

    it("should refuse with a code and positions, and hold no exercise name", () => {
      const result = buildWeekFromGoal(
        goalOf({ days_per_week: 4, equipment: ["ez_bar"] }),
        WEEK_LIBRARY,
      );
      const text = JSON.stringify(result);

      expect(result.ok).toBe(false);
      for (const name of names) {
        expect(text).not.toContain(name);
      }
    });

    it("should return a typed answer and not throw when the draft is refused", () => {
      const repeatedWeekdays = {
        ...WEEK_BUILD_PARAMS_V2,
        weekdays: { ...WEEK_BUILD_PARAMS_V2.weekdays, 2: [0, 0] },
      };

      const result = buildWeekFromGoal(
        goalOf({ days_per_week: 2 }),
        WEEK_LIBRARY,
        repeatedWeekdays,
      );

      expect(result).toStrictEqual({
        ok: false,
        refusal: {
          reason: "draft_invalid",
          problems: [{ path: ["days", 1, "weekday"], rule: "weekday_repeated" }],
        },
      });
    });
  });
});
