import * as copy from "../../../src/copy";

// Every function `src/copy/goalRoutine.ts` exports, called with representative arguments. The voice test
// fails when a function has no row, so no sentence escapes the sweep.
export const samples: Record<string, () => string[]> = {
  describeGoalDayName: () => [
    copy.describeGoalDayName("full_body", 0, 1),
    copy.describeGoalDayName("upper", 0, 2),
    copy.describeGoalDayName("upper", 1, 2),
  ],
  describeGoalRoutineName: () => [
    copy.describeGoalRoutineName({ days: 1, lean: "balanced" }),
    copy.describeGoalRoutineName({ days: 3, lean: "upper" }),
    copy.describeGoalRoutineName({ days: 7, lean: "balanced" }),
  ],
};
