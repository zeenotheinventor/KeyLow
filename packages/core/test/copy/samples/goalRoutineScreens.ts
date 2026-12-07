import * as copy from "../../../src/copy";

// Every function `src/copy/goalRoutineScreens.ts` exports, called with representative arguments. The voice test
// fails when a function has no row, so no sentence escapes the sweep. The names are the boards' invented sample
// data, and the days and minutes are the sample person's answers. A single day is the one plural to check.
export const samples: Record<string, () => string[]> = {
  describeReplacedRoutine: () => [copy.describeReplacedRoutine("Home dumbbells")],
  describeBuiltRoutineRemoved: () => [
    copy.describeBuiltRoutineRemoved("Upper lower and full body"),
  ],
  describeBuiltFromGoal: () => [copy.describeBuiltFromGoal("Upper lower and full body")],
  describeRoutineKept: () => [copy.describeRoutineKept("Home dumbbells")],
  describeBuildOfferBody: () => [copy.describeBuildOfferBody("Home dumbbells")],
  describeTrainGoalBody: () => [
    copy.describeTrainGoalBody(3, 45),
    copy.describeTrainGoalBody(1, 30),
  ],
};
