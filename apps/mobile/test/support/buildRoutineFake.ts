import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { BuildOutcome, UndoOutcome } from "@keylow/api-client";

/**
 * A stand-in for `useBuildRoutineFromGoal` in the tests of the Train tab. The hook's own rules (what it
 * writes, when it answers `offline`, how a second press joins the first) are tested in api-client, so here a
 * test says what the build and the Undo answer. The stand-in does not join a second press, so a test that
 * presses twice sees how many presses reached the work: the screen's own guard is what it proves.
 *
 * A build or an Undo that wrote marks the training reads stale, as the real hook does, so a test changes
 * the backend first and the Train home reads the new routine.
 */
export const buildFake = {
  build: jest.fn<Promise<BuildOutcome>, []>(),
  undo: jest.fn<Promise<UndoOutcome>, []>(),
};

export function resetBuildFake(): void {
  buildFake.build.mockReset();
  buildFake.undo.mockReset();
}

type Held<T> = { promise: Promise<T>; settle: (outcome: T) => void };

/** An answer the test gives later, so it can look at the screen while the work is under way. */
export function holdAnswer<T>(): Held<T> {
  let settle: (outcome: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

/** The routine a build returns, as the boards draw it: three days in a week. */
export const builtRoutine = {
  id: "99999999-9999-4999-8999-999999999999",
  name: "Upper lower and full body",
  is_active: true,
  is_archived: false,
  activated_at: "2026-12-07T09:00:00+00:00",
  days: [],
};

export function useFakeBuildRoutineFromGoal() {
  const queryClient = useQueryClient();
  const [isBuilding, setIsBuilding] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);

  return {
    build: async (): Promise<BuildOutcome> => {
      setIsBuilding(true);
      try {
        const outcome = await buildFake.build();
        if (outcome.kind === "built") {
          void queryClient.invalidateQueries();
        }
        return outcome;
      } finally {
        setIsBuilding(false);
      }
    },
    undo: async (): Promise<UndoOutcome> => {
      setIsUndoing(true);
      try {
        const outcome = await buildFake.undo();
        if (outcome.kind === "undone") {
          void queryClient.invalidateQueries();
        }
        return outcome;
      } finally {
        setIsUndoing(false);
      }
    },
    checkUndo: () => Promise.resolve({ kind: "available" as const }),
    isBuilding,
    isUndoing,
  };
}

/** What `jest.mock("@keylow/api-client", ...)` returns: the real package with the build hook replaced. */
export function apiClientWithBuildFake(): object {
  return {
    ...jest.requireActual<object>("@keylow/api-client"),
    useBuildRoutineFromGoal: useFakeBuildRoutineFromGoal,
  };
}
