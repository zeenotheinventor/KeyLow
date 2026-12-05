import { describeCount } from "./counts";

/*
 * The words of the goal to routine screens (KEY-1141): the end of the goal flow, the built routine, Goal
 * saved and the Train cards, as the boards of docs/canvas/goal-routine print them. Zee approved the canvas on
 * 2026-12-05 (KEY-1142) and the `new-strings` note of `canvas.json` is the source of each value. The routine
 * and day names are not here, they come from `goalRoutine.ts` and are stored on the routine.
 */

/** The buttons and links the screens share. Four of them say my, as drawn and approved on the canvas. */
export const GOAL_ROUTINE_ACTIONS = {
  buildMyRoutine: "Build my routine",
  buildFromGoal: "Build a routine from this goal",
  changeMyAnswers: "Change my answers",
  createMyOwnRoutine: "Create my own routine",
  editRoutine: "Edit routine",
  done: "Done",
  notNow: "Not now",
} as const;

/** What the build refused, said alike on Your priorities and on Train. */
export const GOAL_ROUTINE_CANNOT_BUILD_BODY =
  "There are too few exercises for the equipment you picked. Your goal is saved.";

/** Your priorities, at the end of the goal flow. */
export const GOAL_SUMMARY_BUILD = {
  caption:
    "Ki-Lo sets up a week from these answers and makes it your routine. You can change it afterwards.",
  saveAndBuildAction: "Save goal and build my routine",
  savingName: "Saving your goal and building your routine",
  offlineBody:
    "Your answers are kept on this phone. Saving your goal and building your routine need a connection.",
  buildFailedTitle: "Your routine was not set up",
  buildFailedBody:
    "Your goal is saved. You can try again now, or build your routine from Train later.",
  cannotBuildTitle: "Ki-Lo cannot make a week from these answers",
} as const;

/** The built routine screen. */
export const BUILT_ROUTINE_SCREEN = {
  title: "Your routine",
  undoneBody:
    "You have no routine. Ki-Lo can build it again from your goal, or you can leave it for now.",
  undoFailed: "Undo did not go through, your routine is still active",
  undoUnavailable: "It has changed since it was built, so Undo is no longer offered.",
  otherActive: "Another routine is active now, so Undo is no longer offered.",
} as const;

/** The line under the title when the build took over from another routine, which Routines keeps. */
export const describeReplacedRoutine = (previousName: string): string =>
  `Was ${previousName}, which is kept under Routines`;

/** The line under Undone, with the name of the routine that was removed. */
export const describeBuiltRoutineRemoved = (name: string): string =>
  `${name} is removed. Your goal is kept.`;

/** The title when another routine was made active since the build, so Undo is gone. */
export const describeBuiltFromGoal = (name: string): string => `${name} was built from your goal`;

/** Goal saved, for a person who keeps an active routine. */
export const GOAL_SAVED_SCREEN = {
  title: "Goal saved",
  bannerTitle: "Your goal is saved",
  offerTitle: "A routine for this goal",
} as const;

/** The banner's line, with the name of the routine that stays active. */
export const describeRoutineKept = (name: string): string =>
  `${name} is still your active routine. Nothing in it changed.`;

/** The offer card's body, with the name of the routine that stays under Routines. */
export const describeBuildOfferBody = (activeName: string): string =>
  `Ki-Lo can build a week from your new answers and make it your routine. ${activeName} is kept under Routines.`;

/** The Train card for a stored goal with no routine. */
export const TRAIN_GOAL_NO_ROUTINE = {
  title: "Your goal is set",
  buildingName: "Building your routine",
  offlineLine: "Building your routine needs a connection.",
  buildFailed: "Your routine was not built, nothing changed",
  cannotBuildTitle: "Ki-Lo cannot make a week from your answers",
} as const;

/**
 * The card's body, with the days and minutes of the stored goal. A stored goal holds 15 minutes or more, so
 * the minutes are always plural.
 */
export const describeTrainGoalBody = (days: number, minutes: number): string =>
  `Ki-Lo can build your week from your answers: ${describeCount(days, "day", "days")}, about ${minutes} minutes each. You can change it afterwards.`;

/** The title of the notice on Train that stays after a build. */
export const TRAIN_ROUTINE_BUILT_TITLE = "Your routine is set";
