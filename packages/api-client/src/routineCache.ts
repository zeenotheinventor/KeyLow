import { keys } from "./queryKeys";
import { getActiveRoutine } from "./repos/training";

import type { Database } from "./database.types";
import type { RoutineDetail } from "./repos/routineSchemas";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QueryClient } from "@tanstack/react-query";

/** Puts a stored routine in the cache of its own screen, so the screen that opens it next has it at once. */
export function putRoutineInCache(queryClient: QueryClient, routine: RoutineDetail): void {
  queryClient.setQueryData(keys.training.routine(routine.id), routine);
}

/**
 * Marks the routine library, every routine and the routines' trend rows stale after a write: a saved
 * routine can hold other exercises than the trend rows were read for. Nothing of the plan is touched.
 */
export function refreshRoutines(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: keys.training.routinesAll });
  void queryClient.invalidateQueries({ queryKey: keys.training.routineAll });
  void queryClient.invalidateQueries({ queryKey: keys.training.routineTrendAll });
}

/**
 * Marks every training family stale, for a write that changes the plan: heat, the week and the Train
 * home are worked out from the active routine, and the routines families sit under the same root.
 */
export function refreshTraining(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: keys.training.all });
}

/**
 * Reads the active routine once and writes it in the cache, so the Train home never reads "no active
 * routine" between a write that changed it and the refetch that follows. The entry holds each exercise's
 * mechanic and muscle map, which a stored routine as the build returns it does not carry, so the entry is
 * read and never built from that routine. A read of the entry that started before the write is cancelled
 * first, since it could land afterwards with the old answer. A read that fails leaves the entry as it was,
 * and the refresh the caller makes next reads it again.
 */
export async function putActiveRoutineInCache(
  queryClient: QueryClient,
  client: SupabaseClient<Database>,
): Promise<void> {
  await queryClient.cancelQueries({ queryKey: keys.training.activeRoutine, exact: true });
  try {
    await queryClient.query({
      queryKey: keys.training.activeRoutine,
      queryFn: () => getActiveRoutine(client),
      staleTime: 0,
    });
  } catch {
    // Nothing of the error is kept: it can only say a step and a code, and the refresh reads again.
  }
}
