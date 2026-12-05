import { describe, expect, it } from "vitest";

import {
  BUILT_ROUTINE_SCREEN,
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SAVED_SCREEN,
  GOAL_SUMMARY_BUILD,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_ROUTINE_BUILT_TITLE,
  describeBuildOfferBody,
  describeBuiltFromGoal,
  describeBuiltRoutineRemoved,
  describeReplacedRoutine,
  describeRoutineKept,
  describeTrainGoalBody,
} from "../../src/copy";

// Each expected value is a literal copied from the `new-strings` note of docs/canvas/goal-routine/canvas.json.
describe("the goal to routine screen copy", () => {
  it("should name the buttons the screens share", () => {
    expect(GOAL_ROUTINE_ACTIONS).toEqual({
      buildMyRoutine: "Build my routine",
      buildFromGoal: "Build a routine from this goal",
      changeMyAnswers: "Change my answers",
      createMyOwnRoutine: "Create my own routine",
      editRoutine: "Edit routine",
      done: "Done",
      notNow: "Not now",
    });
  });

  it("should say the cannot build sentence once for both screens", () => {
    expect(GOAL_ROUTINE_CANNOT_BUILD_BODY).toBe(
      "There are too few exercises for the equipment you picked. Your goal is saved.",
    );
  });

  it("should word the end of the goal flow", () => {
    expect(GOAL_SUMMARY_BUILD).toEqual({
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
    });
  });

  it("should word the built routine screen", () => {
    expect(BUILT_ROUTINE_SCREEN).toEqual({
      title: "Your routine",
      undoneBody:
        "You have no routine. Ki-Lo can build it again from your goal, or you can leave it for now.",
      undoFailed: "Undo did not go through, your routine is still active",
      undoUnavailable: "It has changed since it was built, so Undo is no longer offered.",
      otherActive: "Another routine is active now, so Undo is no longer offered.",
    });
  });

  it("should put the routine's name in as given", () => {
    expect(describeReplacedRoutine("Home dumbbells")).toBe(
      "Was Home dumbbells, which is kept under Routines",
    );
    expect(describeBuiltRoutineRemoved("Upper lower and full body")).toBe(
      "Upper lower and full body is removed. Your goal is kept.",
    );
    expect(describeBuiltFromGoal("Upper lower and full body")).toBe(
      "Upper lower and full body was built from your goal",
    );
  });

  it("should word the Goal saved screen", () => {
    expect(GOAL_SAVED_SCREEN).toEqual({
      title: "Goal saved",
      bannerTitle: "Your goal is saved",
      offerTitle: "A routine for this goal",
    });
    expect(describeRoutineKept("Home dumbbells")).toBe(
      "Home dumbbells is still your active routine. Nothing in it changed.",
    );
    expect(describeBuildOfferBody("Home dumbbells")).toBe(
      "Ki-Lo can build a week from your new answers and make it your routine. Home dumbbells is kept under Routines.",
    );
  });

  it("should word the Train card for a goal with no routine", () => {
    expect(TRAIN_GOAL_NO_ROUTINE).toEqual({
      title: "Your goal is set",
      buildingName: "Building your routine",
      offlineLine: "Building your routine needs a connection.",
      buildFailed: "Your routine was not built, nothing changed",
      cannotBuildTitle: "Ki-Lo cannot make a week from your answers",
    });
    expect(TRAIN_ROUTINE_BUILT_TITLE).toBe("Your routine is set");
  });

  it("should put the days and minutes of the goal into the Train body", () => {
    expect(describeTrainGoalBody(3, 45)).toBe(
      "Ki-Lo can build your week from your answers: 3 days, about 45 minutes each. You can change it afterwards.",
    );
  });

  it("should say 1 day for one day", () => {
    expect(describeTrainGoalBody(1, 30)).toBe(
      "Ki-Lo can build your week from your answers: 1 day, about 30 minutes each. You can change it afterwards.",
    );
  });
});
