import { buildWeekFromGoal, draftOfStoredRoutine, routineFingerprint } from "@keylow/core/training";

import { RoutineBuildError, RoutineRuleError } from "../errors";
import { getRoutine } from "./routines";
import { saveRoutine, setActiveRoutine, setRoutineArchived } from "./routineWrites";
import { listSuggestionLibrary } from "./suggestionLibrary";
import { getActiveRoutine } from "./training";
import { getCurrentTrainingGoals } from "./trainingGoals";
import { getActiveSession } from "./trainingSessions";

import type { RoutineDetail } from "./routineSchemas";
import type { Database } from "../database.types";
import type { WeekRefusal } from "@keylow/core/training";
import type { SupabaseClient } from "@supabase/supabase-js";

// Builds a week from the stored goal, makes it the active routine, and takes it back. Everything here is
// health data, so what is thrown names a step, a flag and a database code, never an answer, a name or a
// load. ADR 0005, Amendment 7, "Saving, activating and Undo", records the rules.

/** The codes `set_active_routine` answers with for an archived routine and for one that is not there. */
const ROUTINE_NOT_AVAILABLE = new Set(["22023", "P0002"]);

export type BuildFromGoalResult =
  | { kind: "no_goal" }
  | { kind: "cannot_build"; refusal: WeekRefusal }
  | {
      kind: "built";
      /** The routine as `setActiveRoutine` returns it, with its activation moment. */
      routine: RoutineDetail;
      /** The routine that was active before, or null when none was. */
      previousActiveRoutineId: string | null;
      /** The fingerprint of the routine as stored, which Undo compares with a later read. */
      fingerprint: string;
    };

/** What Undo needs of a build. */
export type RoutineBuilt = {
  routineId: string;
  previousActiveRoutineId: string | null;
  fingerprint: string;
};

/** Why Undo cannot run, as a stable code. The sentence for each is screen copy. */
export type UndoUnavailableReason =
  "workout_in_progress" | "other_active" | "edited" | "previous_unavailable";

/** The reasons the read only checks can find, which are the first three of `UndoUnavailableReason`. */
type CheckedReason = Exclude<UndoUnavailableReason, "previous_unavailable">;

export type UndoCheckResult =
  { kind: "available" } | { kind: "unavailable"; reason: CheckedReason };

export type UndoFromGoalResult =
  { kind: "undone"; archived: boolean } | { kind: "unavailable"; reason: UndoUnavailableReason };

/** Runs one of the reads and the week building that come before any write: whatever fails there is the read step. */
async function readingStep<Value>(read: () => Value | Promise<Value>): Promise<Value> {
  try {
    return await read();
  } catch (error) {
    throw new RoutineBuildError("read", false, error);
  }
}

/** Whether this routine is the active one now, and false when that cannot be read, so the caller assumes the worse case. */
async function isActiveNow(client: SupabaseClient<Database>, id: string): Promise<boolean> {
  try {
    return (await getActiveRoutine(client))?.id === id;
  } catch {
    return false;
  }
}

/**
 * Whether the earlier routine is the active one again, or no routine is active when there was none, and
 * false when that cannot be read. It is the one sign that a restore landed: any other routine being active
 * means the restore did not happen as asked.
 */
async function isEarlierRoutineRestored(
  client: SupabaseClient<Database>,
  previousActiveRoutineId: string | null,
): Promise<boolean> {
  try {
    return ((await getActiveRoutine(client))?.id ?? null) === previousActiveRoutineId;
  } catch {
    return false;
  }
}

/**
 * Makes the saved routine active and resolves to it as stored. `setActiveRoutine` reads the routine back
 * after the change, so a throw can come after the change landed. One read of the active routine tells the
 * two apart. When the saved routine is the active one the activation landed, so it is never archived (the
 * table would refuse, and the person would be told it failed while it is active) and it is read once more.
 * Otherwise the saved routine is archived, so the person is left as they were, and the failure is thrown
 * with `leftover` true only if that archive failed too.
 */
async function activateSaved(
  client: SupabaseClient<Database>,
  savedId: string,
): Promise<RoutineDetail> {
  try {
    const routine = await setActiveRoutine(client, savedId);
    if (routine === null) {
      throw new RoutineBuildError("activate", false, new Error("No routine came back"));
    }
    return routine;
  } catch (error) {
    if (error instanceof RoutineBuildError) {
      throw error;
    }
    if (await isActiveNow(client, savedId)) {
      try {
        const routine = await getRoutine(client, savedId);
        if (routine !== null) {
          return routine;
        }
      } catch (readError) {
        throw new RoutineBuildError("activate", false, readError);
      }
      throw new RoutineBuildError("activate", false, error);
    }
    let leftover = false;
    try {
      await setRoutineArchived(client, savedId, true);
    } catch (archiveError) {
      // The table refuses to archive the active routine, so that routine is not sitting inactive under Routines.
      leftover = !(archiveError instanceof RoutineRuleError);
    }
    throw new RoutineBuildError("activate", leftover, error);
  }
}

/**
 * Builds the week of the stored goal and makes it the active routine: the goal, the active routine (whose
 * id is kept) and the library for the goal's equipment are read, core builds the week, `save_routine`
 * saves it and `set_active_routine` activates it. No goal or a week core refuses writes nothing. When the
 * activation fails after the save landed, one read of the active routine tells whether it landed. If it
 * did (only its read-back failed) the routine is returned as built and never archived. If it did not, the
 * saved routine is archived so the person is left as they were, and the failure is thrown, with `leftover`
 * true only if that archive failed too (an archive refused because the routine is active is not a
 * leftover). When nothing could be read, `leftover` can be true for a routine that is in fact active. When
 * the saved routine is found active but cannot be read, the failure is thrown with no archive. A failure
 * is a `RoutineBuildError`. Nothing is retried here.
 */
export async function buildRoutineFromGoal(
  client: SupabaseClient<Database>,
): Promise<BuildFromGoalResult> {
  const goal = await readingStep(() => getCurrentTrainingGoals(client));
  if (goal === null) {
    return { kind: "no_goal" };
  }
  const previous = await readingStep(() => getActiveRoutine(client));
  const library = await readingStep(() => listSuggestionLibrary(client, goal));
  const week = await readingStep(() => buildWeekFromGoal(goal, library));
  if (!week.ok) {
    return { kind: "cannot_build", refusal: week.refusal };
  }

  let savedId: string;
  try {
    savedId = (await saveRoutine(client, { id: null, draft: week.draft })).id;
  } catch (error) {
    throw new RoutineBuildError("save", false, error);
  }

  const routine = await activateSaved(client, savedId);

  return {
    kind: "built",
    routine,
    previousActiveRoutineId: previous?.id ?? null,
    fingerprint: routineFingerprint(draftOfStoredRoutine(routine)),
  };
}

/**
 * The three checks Undo and its read only check share, written once so they cannot disagree: no workout
 * in progress (ADR 0006, no training Undo during a workout), the built routine is still the active one,
 * and it is still as it was built. The reason of the first that stops it, or null.
 */
async function undoBlockedBy(
  client: SupabaseClient<Database>,
  built: RoutineBuilt,
): Promise<CheckedReason | null> {
  if ((await getActiveSession(client)) !== null) {
    return "workout_in_progress";
  }
  if ((await getActiveRoutine(client))?.id !== built.routineId) {
    return "other_active";
  }
  const stored = await getRoutine(client, built.routineId);
  if (stored === null || routineFingerprint(draftOfStoredRoutine(stored)) !== built.fingerprint) {
    return "edited";
  }
  return null;
}

/** Whether the error is the database refusing a routine that is archived (22023) or not there (P0002). */
function isRoutineNotAvailable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const { cause } = error;
  return (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    typeof cause.code === "string" &&
    ROUTINE_NOT_AVAILABLE.has(cause.code)
  );
}

/**
 * Whether Undo would run now, from its first three checks, and nothing is written. It cannot see
 * `previous_unavailable`, which only the restoring call finds.
 */
export async function checkUndoRoutineFromGoal(
  client: SupabaseClient<Database>,
  built: RoutineBuilt,
): Promise<UndoCheckResult> {
  const reason = await undoBlockedBy(client, built);
  return reason === null ? { kind: "available" } : { kind: "unavailable", reason };
}

/**
 * Takes a built routine back: after the checks of `checkUndoRoutineFromGoal`, `set_active_routine` makes
 * the earlier routine active again (or clears the active routine when there was none) in one
 * transaction, so a failure there leaves the built routine active, and then the built routine is
 * archived, never deleted. An earlier routine archived or gone meanwhile is `previous_unavailable` and
 * nothing changed. The restoring call reads the routine back after the change, so when it throws one read
 * of the active routine tells whether the restore landed: it did only if the earlier routine is the active
 * one again (or none is, when there was none). If any other routine is active, or that read fails, the
 * failure
 * is thrown. When only the last archive fails the active routine is already back, so the answer is
 * `undone` with `archived` false. Any other failure throws.
 */
export async function undoRoutineFromGoal(
  client: SupabaseClient<Database>,
  built: RoutineBuilt,
): Promise<UndoFromGoalResult> {
  const reason = await undoBlockedBy(client, built);
  if (reason !== null) {
    return { kind: "unavailable", reason };
  }

  try {
    await setActiveRoutine(client, built.previousActiveRoutineId);
  } catch (error) {
    if (built.previousActiveRoutineId !== null && isRoutineNotAvailable(error)) {
      return { kind: "unavailable", reason: "previous_unavailable" };
    }
    // The call reads the routine back after the change, so a throw can come after the restore landed.
    if (!(await isEarlierRoutineRestored(client, built.previousActiveRoutineId))) {
      throw error;
    }
  }

  try {
    await setRoutineArchived(client, built.routineId, true);
  } catch {
    return { kind: "undone", archived: false };
  }
  return { kind: "undone", archived: true };
}
