import { describe, expect, it } from "vitest";

import { describeGoalDayName, describeGoalRoutineName, GOAL_DAY_NAMES } from "../../src/copy";

/*
 * The names a week built from the goal answers gives its routine and its days (ADR 0005, Amendment 7,
 * KEY-1144, Table 7). Every name is a literal here, so changing one word turns a test red. They are screen
 * copy that Zee may change on the canvas of KEY-1142.
 */

describe("GOAL_DAY_NAMES", () => {
  it("should hold the plain name of each day kind", () => {
    expect(GOAL_DAY_NAMES).toStrictEqual({
      full_body: "Full body",
      upper: "Upper",
      lower: "Lower",
      push: "Push",
      pull: "Pull",
      legs: "Legs",
    });
  });
});

describe("describeGoalDayName", () => {
  it("should give a kind that appears once its plain name", () => {
    expect(describeGoalDayName("full_body", 0, 1)).toBe("Full body");
    expect(describeGoalDayName("legs", 0, 1)).toBe("Legs");
  });

  it("should give a kind that appears more than once a letter in order of appearance", () => {
    expect(describeGoalDayName("upper", 0, 2)).toBe("Upper A");
    expect(describeGoalDayName("upper", 1, 2)).toBe("Upper B");
    expect(describeGoalDayName("push", 2, 3)).toBe("Push C");
  });
});

describe("describeGoalRoutineName", () => {
  it.each([
    [1, "balanced", "Full body, 1 day a week"],
    [2, "balanced", "Full body, 2 days a week"],
    [3, "balanced", "Upper, lower and full body, 3 days a week"],
    [3, "upper", "Upper and lower, 3 days a week"],
    [3, "lower", "Lower and upper, 3 days a week"],
    [4, "balanced", "Upper and lower, 4 days a week"],
    [5, "balanced", "Upper, lower, push, pull and legs, 5 days a week"],
    [6, "balanced", "Push, pull and legs, 6 days a week"],
    [7, "balanced", "Push, pull, legs and full body, 7 days a week"],
  ] as const)("should name %i days with a %s lean", (days, lean, name) => {
    expect(describeGoalRoutineName({ days, lean })).toBe(name);
  });

  it.each([1, 2, 4, 5, 6, 7] as const)("should name %i days the same for every lean", (days) => {
    const balanced = describeGoalRoutineName({ days, lean: "balanced" });

    expect(describeGoalRoutineName({ days, lean: "upper" })).toBe(balanced);
    expect(describeGoalRoutineName({ days, lean: "lower" })).toBe(balanced);
  });
});
