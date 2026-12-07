import { useContext } from "react";

import { GoalRoutineBuildContext } from "./goalRoutineBuildContext";

import type { GoalRoutineBuildContextValue } from "./goalRoutineBuildContext";

/** The build the goal flow holds, which Your priorities builds with and the built routine screen undoes. Only a screen inside the flow's stack may call it. */
export function useGoalRoutineBuild(): GoalRoutineBuildContextValue {
  const context = useContext(GoalRoutineBuildContext);
  if (context === undefined) {
    throw new Error("useGoalRoutineBuild must be used inside a GoalRoutineBuildProvider");
  }

  return context;
}
