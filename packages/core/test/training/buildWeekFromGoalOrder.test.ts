import { describe, expect, it } from "vitest";

import { CURATED_LIBRARY } from "./curatedLibrary";
import { evenState } from "./suggestGolden";
import { SHARED_MUSCLE_LIBRARY } from "./weekLibrary";
import {
  buildWeekFromGoal,
  deriveMusclePriority,
  GOAL_PRESETS_V1,
  suggestSession,
  SUGGEST_PARAMS_V2,
  WEEK_BUILD_PARAMS_V2,
  WEEK_BUILD_PARAMS_V3,
} from "../../src/training";

import type {
  BuiltWeek,
  Equipment,
  ExerciseMechanic,
  MuscleId,
  SuggestExercise,
  WeekBuildParams,
  WeekGoal,
} from "../../src/training";

/*
 * How the week builder orders the exercises of one lead muscle (ADR 0005, Amendment 8): an exercise no
 * earlier day used, then the staple tier, then the order of a suggestion. The small libraries here give
 * every option the same score, so only the order under test decides the pick.
 */

const exercise = (
  sourceRef: string,
  mechanic: ExerciseMechanic = "isolation",
  primary: readonly MuscleId[] = ["biceps"],
): SuggestExercise => ({
  id: sourceRef,
  source_ref: sourceRef,
  name: sourceRef,
  equipment: "dumbbell",
  mechanic,
  muscles: primary.map((muscle_id) => ({ muscle_id, role: "primary", weight: 1 })),
});

const goalOf = (
  daysPerWeek: number,
  overrides: Partial<Pick<WeekGoal, "focus" | "session_minutes">> = {},
  equipment: Equipment[] = ["dumbbell"],
): WeekGoal => {
  const answers = {
    goal: "aesthetic" as const,
    focus: [],
    days_per_week: daysPerWeek,
    session_minutes: 90,
    equipment,
    experience: "intermediate" as const,
    ...overrides,
  };
  return { ...answers, muscle_priority: deriveMusclePriority(answers, GOAL_PRESETS_V1) };
};

const withTiers = (stapleTiers: Readonly<Record<string, 1 | 2>>): WeekBuildParams => ({
  ...WEEK_BUILD_PARAMS_V3,
  exerciseOrder: { stapleTiers },
});

const builtWeek = (
  goal: WeekGoal,
  library: readonly SuggestExercise[],
  params?: WeekBuildParams,
): BuiltWeek => {
  const result = buildWeekFromGoal(goal, library, params);
  if (!result.ok) {
    throw new Error("The week should have been built");
  }
  return result;
};

const idsOfDays = (week: BuiltWeek): string[][] =>
  week.draft.days.map((day) => day.exercises.map((each) => each.exercise_id));

const mostShared = (days: readonly (readonly string[])[]): number =>
  Math.max(
    0,
    ...days.flatMap((first, index) =>
      days.slice(index + 1).map((second) => first.filter((id) => second.includes(id)).length),
    ),
  );

describe("buildWeekFromGoal order of a lead's exercises", () => {
  describe("the staple tier", () => {
    it("should pick tier 1 before tier 2 and before an exercise with no tier", () => {
      const library = [exercise("A_Curl"), exercise("B_Curl"), exercise("C_Curl")];
      const params = withTiers({ B_Curl: 2, C_Curl: 1 });

      expect(idsOfDays(builtWeek(goalOf(1), library, params))).toStrictEqual([["C_Curl"]]);
    });

    it("should pick tier 2 before an exercise with no tier", () => {
      const library = [exercise("A_Curl"), exercise("B_Curl")];
      const params = withTiers({ B_Curl: 2 });

      expect(idsOfDays(builtWeek(goalOf(1), library, params))).toStrictEqual([["B_Curl"]]);
    });

    it("should rank an exercise that has no source_ref last", () => {
      const withoutRef: SuggestExercise = {
        id: "own",
        name: "Aaa Own Curl",
        equipment: "dumbbell",
        mechanic: "isolation",
        muscles: [{ muscle_id: "biceps", role: "primary", weight: 1 }],
      };
      const library = [withoutRef, exercise("B_Curl")];
      const params = withTiers({ B_Curl: 2 });

      expect(idsOfDays(builtWeek(goalOf(1), library, params))).toStrictEqual([["B_Curl"]]);
    });

    it("should rank a source_ref that is a property of every object as unranked", () => {
      const library = [exercise("constructor"), exercise("B_Curl")];
      const params = withTiers({ B_Curl: 2 });

      expect(idsOfDays(builtWeek(goalOf(1), library, params))).toStrictEqual([["B_Curl"]]);
    });

    it("should rank a tier before the score of the exercise", () => {
      const library = [
        exercise("A_Biceps_And_Forearms", "isolation", ["biceps", "forearms"]),
        exercise("B_Curl"),
      ];
      const params = withTiers({ B_Curl: 1 });

      // The forearms then lead the other exercise, so the first of the day is the one under test.
      expect(idsOfDays(builtWeek(goalOf(1), library, params))[0]?.[0]).toBe("B_Curl");
    });
  });

  describe("an exercise an earlier day used", () => {
    it("should pick an unused exercise over a used tier 1 exercise", () => {
      const library = [exercise("A_Curl"), exercise("C_Curl")];
      const params = withTiers({ C_Curl: 1 });

      expect(idsOfDays(builtWeek(goalOf(2), library, params))).toStrictEqual([
        ["C_Curl"],
        ["A_Curl"],
      ]);
    });

    it("should pick the used exercise again when it is the only option for the lead", () => {
      const library = [exercise("C_Curl")];

      expect(idsOfDays(builtWeek(goalOf(2), library, withTiers({ C_Curl: 1 })))).toStrictEqual([
        ["C_Curl"],
        ["C_Curl"],
      ]);
    });
  });

  describe("a day that is filled fresh", () => {
    it("should still pick the exercises no earlier day used", () => {
      const twins = SHARED_MUSCLE_LIBRARY.map((each) => ({
        ...each,
        id: `${each.id}-twin`,
        name: `${each.name} B`,
      }));
      const goal: WeekGoal = {
        ...goalOf(2),
        experience: "advanced",
        muscle_priority: { biceps: 2, triceps: 2, calves: 2 },
      };

      const week = builtWeek(goal, [...SHARED_MUSCLE_LIBRARY, ...twins]);

      expect(week.days.map(({ filledFresh }) => filledFresh)).toStrictEqual([false, true]);
      expect(idsOfDays(week)[1]).toStrictEqual(twins.map(({ id }) => id));
    });
  });

  describe("when neither decides", () => {
    it("should keep the order of a suggestion: score, compound first, then name", () => {
      const library = [
        exercise("Z_Curl", "compound"),
        exercise("A_Curl"),
        exercise("B_Curl", "compound"),
      ];

      expect(idsOfDays(builtWeek(goalOf(1), library, withTiers({})))).toStrictEqual([["B_Curl"]]);
    });
  });

  describe("the params", () => {
    it("should make the week of WEEK_BUILD_PARAMS_V3 the default", () => {
      const library = [exercise("A_Curl"), exercise("C_Curl")];
      const goal = goalOf(2);

      expect(builtWeek(goal, library)).toStrictEqual(
        builtWeek(goal, library, WEEK_BUILD_PARAMS_V3),
      );
    });

    it("should leave WEEK_BUILD_PARAMS_V2 picking by name and repeating, as before", () => {
      const library = [exercise("A_Curl"), exercise("C_Curl")];

      expect(idsOfDays(builtWeek(goalOf(2), library, WEEK_BUILD_PARAMS_V2))).toStrictEqual([
        ["A_Curl"],
        ["A_Curl"],
      ]);
    });
  });
});

describe("buildWeekFromGoal order of the exercises within a day", () => {
  const library = [
    exercise("A_Biceps_Isolation_Unranked", "isolation", ["biceps"]),
    exercise("B_Triceps_Compound_Unranked", "compound", ["triceps"]),
    exercise("C_Calves_Compound_Tier2", "compound", ["calves"]),
    exercise("D_Forearms_Isolation_Tier1", "isolation", ["forearms"]),
    exercise("E_Lats_Compound_Tier1", "compound", ["lats"]),
    exercise("F_Quads_Compound_Unranked", "compound", ["quads"]),
  ];
  const tiers = {
    C_Calves_Compound_Tier2: 2,
    D_Forearms_Isolation_Tier1: 1,
    E_Lats_Compound_Tier1: 1,
  } as const;

  it("should put compounds first, and in each group tier 1, then tier 2, then unranked", () => {
    const [day] = idsOfDays(builtWeek(goalOf(1), library, withTiers(tiers)));

    expect(day).toStrictEqual([
      "E_Lats_Compound_Tier1",
      "C_Calves_Compound_Tier2",
      "B_Triceps_Compound_Unranked",
      "F_Quads_Compound_Unranked",
      "D_Forearms_Isolation_Tier1",
      "A_Biceps_Isolation_Unranked",
    ]);
  });

  it("should leave WEEK_BUILD_PARAMS_V2 with compounds first in the order picked", () => {
    const [day] = idsOfDays(builtWeek(goalOf(1), library, WEEK_BUILD_PARAMS_V2));

    expect(day).toStrictEqual([
      "E_Lats_Compound_Tier1",
      "B_Triceps_Compound_Unranked",
      "F_Quads_Compound_Unranked",
      "C_Calves_Compound_Tier2",
      "A_Biceps_Isolation_Unranked",
      "D_Forearms_Isolation_Tier1",
    ]);
  });
});

describe("a suggestion with and without the staple data", () => {
  const pickedIds = (library: readonly SuggestExercise[]): string[] => {
    const suggestion = suggestSession(evenState(0, 0), goalOf(1), library, {}, SUGGEST_PARAMS_V2);
    if (suggestion.kind !== "session") {
      throw new Error("Expected a session");
    }
    return suggestion.exercises.map((each) => each.exercise_id);
  };

  it("should pick the same exercises when the library carries a source_ref and when it does not", () => {
    const library = [exercise("A_Curl"), exercise("B_Curl"), exercise("C_Curl")];
    const withoutRef = library.map(({ source_ref: _sourceRef, ...rest }) => rest);

    expect(pickedIds(library)).toStrictEqual(pickedIds(withoutRef));
    expect(pickedIds(library)).toStrictEqual(["A_Curl"]);
  });
});

describe("buildWeekFromGoal on the curated library", () => {
  const allEquipment: Equipment[] = [
    "barbell",
    "dumbbell",
    "kettlebell",
    "cable",
    "machine",
    "smith_machine",
    "ez_bar",
    "band",
    "bodyweight",
  ];
  const vTaperAndGlutes = (daysPerWeek: number, equipment: Equipment[]): WeekGoal =>
    goalOf(daysPerWeek, { focus: ["v_taper", "glutes"], session_minutes: 45 }, equipment);

  const namesOfDays = (week: BuiltWeek): string[][] =>
    idsOfDays(week).map((ids) =>
      ids.map((id) => CURATED_LIBRARY.find((each) => each.id === id)?.name ?? "not in the library"),
    );

  it("should build this week for the example person on three days with a full gym", () => {
    const week = builtWeek(vTaperAndGlutes(3, allEquipment), CURATED_LIBRARY);

    expect(namesOfDays(week)).toStrictEqual([
      [
        "Barbell Incline Bench Press - Medium Grip",
        "Bent Over Barbell Row",
        "Barbell Bench Press - Medium Grip",
        "Side Lateral Raise",
      ],
      ["Barbell Deadlift", "Barbell Squat", "One-Arm Kettlebell Swings", "Thigh Abductor"],
      ["Face Pull", "Monster Walk", "Barbell Curl", "Cable Seated Lateral Raise"],
    ]);
  });

  it("should build this week for the example person on four days with a full gym", () => {
    const week = builtWeek(vTaperAndGlutes(4, allEquipment), CURATED_LIBRARY);

    expect(namesOfDays(week)).toStrictEqual([
      [
        "Barbell Incline Bench Press - Medium Grip",
        "Bent Over Barbell Row",
        "Barbell Bench Press - Medium Grip",
        "Side Lateral Raise",
      ],
      ["Barbell Deadlift", "Barbell Squat", "One-Arm Kettlebell Swings", "Thigh Abductor"],
      ["Face Pull", "Inverted Row", "Barbell Curl", "Cable Seated Lateral Raise"],
      ["Barbell Hip Thrust", "Bodyweight Squat", "Monster Walk", "Calf Raises - With Bands"],
    ]);
  });

  it("should build this week for the example person on three days with home equipment", () => {
    const week = builtWeek(vTaperAndGlutes(3, ["dumbbell", "bodyweight", "band"]), CURATED_LIBRARY);

    expect(namesOfDays(week)).toStrictEqual([
      ["Incline Dumbbell Press", "Inverted Row", "Side Lateral Raise", "Band Pull Apart"],
      ["Bodyweight Squat", "Stiff-Legged Dumbbell Deadlift", "Glute Kickback", "Monster Walk"],
      [
        "One-Arm Dumbbell Row",
        "Push-Ups With Feet Elevated",
        "Lateral Raise - With Bands",
        "Side Leg Raises",
      ],
    ]);
  });

  it("should share at most one exercise between two days of a four day week", () => {
    const week = builtWeek(vTaperAndGlutes(4, allEquipment), CURATED_LIBRARY);

    expect(mostShared(idsOfDays(week))).toBeLessThanOrEqual(1);
  });

  it("should give the same week when the library comes in another order", () => {
    const goal = vTaperAndGlutes(4, allEquipment);
    const reversed = [...CURATED_LIBRARY].reverse();
    const rotated = [...CURATED_LIBRARY.slice(100), ...CURATED_LIBRARY.slice(0, 100)];
    const week = builtWeek(goal, CURATED_LIBRARY);

    expect(builtWeek(goal, reversed)).toStrictEqual(week);
    expect(builtWeek(goal, rotated)).toStrictEqual(week);
  });
});
