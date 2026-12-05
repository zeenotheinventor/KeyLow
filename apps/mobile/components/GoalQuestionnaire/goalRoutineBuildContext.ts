import { createContext } from "react";

import type { BuildOutcome, RoutineDetail, UndoCheck, UndoOutcome } from "@keylow/api-client";

export type GoalRoutineBuildContextValue = Readonly<{
  /** Builds the week from the stored goal and makes it the active routine. A build that lands is kept as `builtRoutine`. */
  build: () => Promise<BuildOutcome>;
  /** Takes back the last routine this flow built, and only that one. */
  undo: () => Promise<UndoOutcome>;
  /** Asks the questions Undo asks, and writes nothing. */
  checkUndo: () => Promise<UndoCheck>;
  /** Whether an Undo is running. */
  isUndoing: boolean;
  /** The routine the flow built last, which the built routine screen draws, or null before any build landed. */
  builtRoutine: RoutineDetail | null;
  /** The routine that was active before the last build and is kept under Routines, or null when there was none or no build landed. */
  replacedRoutineId: string | null;
}>;

export const GoalRoutineBuildContext = createContext<GoalRoutineBuildContextValue | undefined>(
  undefined,
);
