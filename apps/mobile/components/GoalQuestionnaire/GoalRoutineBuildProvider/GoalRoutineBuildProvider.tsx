import { useBuildRoutineFromGoal } from "@keylow/api-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { GoalRoutineBuildContext } from "../goalRoutineBuildContext";

import type { GoalRoutineBuildProviderProps } from "./types";
import type { RoutineDetail } from "@keylow/api-client";

/**
 * Holds the one `useBuildRoutineFromGoal()` of the goal flow, so Your priorities builds and the built routine
 * screen undoes that same build: the hook only undoes its own last build. It also keeps the routine the build
 * made, since an address cannot carry it. The calls it hands out keep one identity for as long as the flow is
 * open, so a screen can use them in an effect without it running again on every render.
 */
export function GoalRoutineBuildProvider({ children }: GoalRoutineBuildProviderProps) {
  const buildFromGoal = useBuildRoutineFromGoal();
  const [builtRoutine, setBuiltRoutine] = useState<RoutineDetail | null>(null);
  const latest = useRef(buildFromGoal);
  useEffect(() => {
    latest.current = buildFromGoal;
  });

  const build = useCallback(async () => {
    const outcome = await latest.current.build();
    if (outcome.kind === "built") {
      setBuiltRoutine(outcome.routine);
    }
    return outcome;
  }, []);
  const undo = useCallback(() => latest.current.undo(), []);
  const checkUndo = useCallback(() => latest.current.checkUndo(), []);
  const { isUndoing } = buildFromGoal;
  const value = useMemo(
    () => ({ build, undo, checkUndo, isUndoing, builtRoutine }),
    [build, undo, checkUndo, isUndoing, builtRoutine],
  );

  return (
    <GoalRoutineBuildContext.Provider value={value}>{children}</GoalRoutineBuildContext.Provider>
  );
}
