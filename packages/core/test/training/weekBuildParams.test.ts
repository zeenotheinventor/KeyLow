import { describe, expect, it } from "vitest";

import {
  MUSCLE_IDS,
  SUGGEST_PARAMS_V2,
  TRAINING_PARAMS_VERSION_V2,
  WEEK_BUILD_PARAMS_V2,
} from "../../src/training";

import type { DayKind } from "../../src/training";

/*
 * The week builder's tables of ADR 0005, Amendment 7 (KEY-1144, Tables 1, 3 and 4). Every value is a
 * literal written out here, never read from the params, so changing one value alone turns a test red.
 * A change to a value is a new params object (`WEEK_BUILD_PARAMS_V3`), never an edit of this one.
 */

const sorted = (muscles: readonly string[]): string[] => [...muscles].sort();

const NEVER_LEAD = ["abs", "neck", "obliques"];

const UPPER_MUSCLES = [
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

const LOWER_MUSCLES = [
  "lower_back",
  "glute_max",
  "glute_med",
  "quads",
  "hamstrings",
  "adductors",
  "calves",
  "tibialis",
];

const PUSH_MUSCLES = ["chest_upper", "chest_lower", "delt_front", "delt_side", "triceps"];

const PULL_MUSCLES = ["lats", "traps_upper", "traps_mid", "delt_rear", "biceps", "forearms"];

describe("WEEK_BUILD_PARAMS_V2", () => {
  it("should ride on keylow-training-v2 and the suggestion params", () => {
    expect(WEEK_BUILD_PARAMS_V2.version).toBe(TRAINING_PARAMS_VERSION_V2);
    expect(WEEK_BUILD_PARAMS_V2.version).toBe("keylow-training-v2");
    expect(WEEK_BUILD_PARAMS_V2.suggest).toBe(SUGGEST_PARAMS_V2);
  });

  it("should hold exactly these keys, so a new value is noticed here", () => {
    expect(Object.keys(WEEK_BUILD_PARAMS_V2).sort()).toStrictEqual([
      "dayMuscles",
      "splits",
      "suggest",
      "version",
      "weekdays",
    ]);
  });

  describe("the muscles of each day kind (Table 1)", () => {
    const expectedMuscles: readonly [DayKind, string[]][] = [
      ["full_body", sorted(MUSCLE_IDS)],
      ["upper", sorted([...UPPER_MUSCLES, ...NEVER_LEAD])],
      ["lower", sorted([...LOWER_MUSCLES, ...NEVER_LEAD])],
      ["push", sorted([...PUSH_MUSCLES, ...NEVER_LEAD])],
      ["pull", sorted([...PULL_MUSCLES, ...NEVER_LEAD])],
      ["legs", sorted([...LOWER_MUSCLES, ...NEVER_LEAD])],
    ];

    it.each(expectedMuscles)("should hold these muscles for %s", (kind, muscles) => {
      expect(sorted(WEEK_BUILD_PARAMS_V2.dayMuscles[kind])).toStrictEqual(muscles);
    });

    it("should name 22 muscles for a full body day", () => {
      expect(WEEK_BUILD_PARAMS_V2.dayMuscles.full_body).toHaveLength(22);
    });

    it("should have upper and lower together hold all 22 muscles", () => {
      const together = new Set([
        ...WEEK_BUILD_PARAMS_V2.dayMuscles.upper,
        ...WEEK_BUILD_PARAMS_V2.dayMuscles.lower,
      ]);

      expect([...together].sort()).toStrictEqual(sorted(MUSCLE_IDS));
    });

    it("should have push, pull and legs together hold all 22 muscles", () => {
      const together = new Set([
        ...WEEK_BUILD_PARAMS_V2.dayMuscles.push,
        ...WEEK_BUILD_PARAMS_V2.dayMuscles.pull,
        ...WEEK_BUILD_PARAMS_V2.dayMuscles.legs,
      ]);

      expect([...together].sort()).toStrictEqual(sorted(MUSCLE_IDS));
    });
  });

  describe("the split by days a week and lean (Table 3)", () => {
    it.each([
      [1, "balanced", ["full_body"]],
      [2, "balanced", ["full_body", "full_body"]],
      [3, "balanced", ["upper", "lower", "full_body"]],
      [3, "upper", ["upper", "lower", "upper"]],
      [3, "lower", ["lower", "upper", "lower"]],
      [4, "balanced", ["upper", "lower", "upper", "lower"]],
      [5, "balanced", ["upper", "lower", "push", "pull", "legs"]],
      [6, "balanced", ["push", "pull", "legs", "push", "pull", "legs"]],
      [7, "balanced", ["push", "pull", "legs", "push", "pull", "legs", "full_body"]],
    ] as const)("should hold the row for %i days with a %s lean", (days, lean, kinds) => {
      expect(WEEK_BUILD_PARAMS_V2.splits[lean][days]).toStrictEqual(kinds);
    });

    it.each([1, 2, 4, 5, 6, 7] as const)(
      "should give %i days the same split for every lean",
      (days) => {
        expect(WEEK_BUILD_PARAMS_V2.splits.upper[days]).toStrictEqual(
          WEEK_BUILD_PARAMS_V2.splits.balanced[days],
        );
        expect(WEEK_BUILD_PARAMS_V2.splits.lower[days]).toStrictEqual(
          WEEK_BUILD_PARAMS_V2.splits.balanced[days],
        );
      },
    );
  });

  describe("the split rows and the weekday rows", () => {
    it.each([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
      [7, 7],
    ] as const)(
      "should give %i days exactly %i kinds and weekdays in every lean",
      (days, count) => {
        expect(WEEK_BUILD_PARAMS_V2.weekdays[days]).toHaveLength(count);
        expect(WEEK_BUILD_PARAMS_V2.splits.balanced[days]).toHaveLength(count);
        expect(WEEK_BUILD_PARAMS_V2.splits.upper[days]).toHaveLength(count);
        expect(WEEK_BUILD_PARAMS_V2.splits.lower[days]).toHaveLength(count);
      },
    );
  });

  describe("the weekdays, 0 Monday to 6 Sunday (Table 4)", () => {
    it.each([
      [1, [0]],
      [2, [0, 3]],
      [3, [0, 2, 4]],
      [4, [0, 1, 3, 5]],
      [5, [0, 1, 2, 4, 5]],
      [6, [0, 1, 2, 3, 4, 5]],
      [7, [0, 1, 2, 3, 4, 5, 6]],
    ] as const)("should hold the weekdays of %i days", (days, weekdays) => {
      expect(WEEK_BUILD_PARAMS_V2.weekdays[days]).toStrictEqual(weekdays);
    });
  });
});
