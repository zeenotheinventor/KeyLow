import { GOAL_QUESTION_STEPS } from "@keylow/core/copy";

import type { GoalQuestionStep } from "@keylow/core/copy";

/** The goal questionnaire, a full screen pushed over the tabs. Its address opens the first question. */
export const goalPath = (): string => "/goal";

/** One question of the six, by its number from 1 to 6. */
export const goalQuestionPath = (step: number): string => `${goalPath()}/${step}`;

/** One question by its name, at its place among the six, so no caller writes the number. */
export const goalQuestionPathOf = (step: GoalQuestionStep): string =>
  goalQuestionPath(GOAL_QUESTION_STEPS.indexOf(step) + 1);

/** The priorities summary the last question leads to. */
export const goalSummaryPath = (): string => `${goalPath()}/summary`;

/** "Your routine", the screen the flow lands on once a routine is built from the goal. */
export const goalRoutinePath = (): string => `${goalPath()}/routine`;

/** "Goal saved", which a person who keeps an active routine lands on after saving a changed goal. */
export const goalSavedPath = (): string => `${goalPath()}/saved`;

/**
 * The question an address names: its number from 1 to 6 as written, or `undefined` for anything else. A
 * repeated parameter gives a list, and the first value is read.
 */
export function readGoalStep(
  parameter: string | string[] | undefined,
): GoalQuestionStep | undefined {
  const value = Array.isArray(parameter) ? parameter[0] : parameter;
  return GOAL_QUESTION_STEPS.find((_step, index) => String(index + 1) === value);
}
