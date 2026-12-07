import { onlineManager, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

import { useSupabase } from "../KeyLowProvider";
import { useSingleFlight } from "./useSingleFlight";
import {
  buildRoutineFromGoal,
  checkUndoRoutineFromGoal,
  undoRoutineFromGoal,
} from "../repos/goalRoutine";
import { putActiveRoutineInCache, putRoutineInCache, refreshTraining } from "../routineCache";

import type { RoutineBuilt, UndoUnavailableReason } from "../repos/goalRoutine";
import type { RoutineDetail } from "../repos/routineSchemas";
import type { WeekRefusal } from "@keylow/core/training";

export type BuildOutcome =
  | {
      kind: "built";
      routine: RoutineDetail;
      /** The routine that was active before and is now inactive, or null when there was none. */
      replacedRoutineId: string | null;
    }
  | { kind: "cannot_build"; refusal: WeekRefusal }
  | { kind: "no_goal" }
  | { kind: "offline" }
  | { kind: "failed" };

export type UndoOutcome =
  | { kind: "undone" }
  | { kind: "unavailable"; reason: UndoUnavailableReason }
  | { kind: "offline" }
  | { kind: "failed" }
  | { kind: "nothing_to_undo" };

export type UndoCheck =
  | { kind: "available" }
  | { kind: "unavailable"; reason: UndoUnavailableReason }
  | { kind: "offline" }
  | { kind: "nothing_to_undo" }
  | { kind: "failed" };

/**
 * Builds a week from the stored goal and makes it the active routine, and takes it back. The outcomes are
 * data and the screen chooses the words: nothing here is copy, and no error or goal answer is passed on.
 *
 * `build` needs a connection and answers `offline` without a request. A throw is `failed`, and the
 * database is then as it was (a routine saved but not activated is archived), so Retry is `build` again.
 * A second press while one is pending joins it. `undo` takes back the last `built` outcome of this hook
 * instance and nothing else: it lives as long as the screen that holds the hook and is never persisted.
 * `checkUndo` asks the same questions as `undo` without writing, for a screen that must say before any
 * press that Undo is gone. After a build or an undo that wrote, the active routine is read once and put in
 * the cache before the answer, so the Train home never reads "no active routine" in between. A failed
 * read leaves the entry as it was. After a build or an undo that wrote, or failed, every training query
 * is marked stale, since the plan changed. An answer that wrote nothing refreshes nothing, except an Undo
 * that is unavailable because of `other_active`, `edited` or `previous_unavailable`, which says the cache
 * is out of date. `workout_in_progress` and `checkUndo` never refresh.
 */
export function useBuildRoutineFromGoal() {
  const client = useSupabase();
  const queryClient = useQueryClient();
  const lastBuilt = useRef<RoutineBuilt | null>(null);

  async function run(): Promise<BuildOutcome> {
    if (!onlineManager.isOnline()) {
      return { kind: "offline" };
    }
    try {
      const result = await buildRoutineFromGoal(client);
      if (result.kind !== "built") {
        return result;
      }
      lastBuilt.current = {
        routineId: result.routine.id,
        previousActiveRoutineId: result.previousActiveRoutineId,
        fingerprint: result.fingerprint,
      };
      putRoutineInCache(queryClient, result.routine);
      await putActiveRoutineInCache(queryClient, client);
      refreshTraining(queryClient);
      return {
        kind: "built",
        routine: result.routine,
        replacedRoutineId: result.previousActiveRoutineId,
      };
    } catch {
      // Not read or passed on: the error can only say a step and a code, and the screen needs neither.
      refreshTraining(queryClient);
      return { kind: "failed" };
    }
  }

  async function runUndo(): Promise<UndoOutcome> {
    const built = lastBuilt.current;
    if (built === null) {
      return { kind: "nothing_to_undo" };
    }
    if (!onlineManager.isOnline()) {
      return { kind: "offline" };
    }
    try {
      const result = await undoRoutineFromGoal(client, built);
      if (result.kind === "unavailable") {
        // Every reason but a workout says the cache the screen drew from is out of date.
        if (result.reason !== "workout_in_progress") {
          refreshTraining(queryClient);
        }
        return result;
      }
      lastBuilt.current = null;
      await putActiveRoutineInCache(queryClient, client);
      refreshTraining(queryClient);
      return { kind: "undone" };
    } catch {
      refreshTraining(queryClient);
      return { kind: "failed" };
    }
  }

  const buildOnce = useSingleFlight(run, () => "build");
  const undoOnce = useSingleFlight(runUndo, () => "undo");
  const building = useMutation({ networkMode: "always", mutationFn: buildOnce });
  const undoing = useMutation({ networkMode: "always", mutationFn: undoOnce });

  async function checkUndo(): Promise<UndoCheck> {
    const built = lastBuilt.current;
    if (built === null) {
      return { kind: "nothing_to_undo" };
    }
    if (!onlineManager.isOnline()) {
      return { kind: "offline" };
    }
    try {
      return await checkUndoRoutineFromGoal(client, built);
    } catch {
      return { kind: "failed" };
    }
  }

  return {
    build: (): Promise<BuildOutcome> => building.mutateAsync(),
    undo: (): Promise<UndoOutcome> => undoing.mutateAsync(),
    checkUndo,
    isBuilding: building.isPending,
    isUndoing: undoing.isPending,
  };
}
