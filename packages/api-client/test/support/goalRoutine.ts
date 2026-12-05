import { HttpResponse, http } from "msw";
import { z } from "zod";

import { goldenLibraryRows } from "./goldenLibraryRows";
import { REST_URL, postgrestError, postgrestRows } from "./postgrest";
import { trainingGoalsRow } from "./trainingGoals";

import type { GoalAnswers } from "@keylow/core/training";
import type { SetupServer } from "msw/node";

/** A goal answer and a routine name nobody would pick by chance, to look for in a key, an error or a log. */
export const RECOGNISABLE_GOAL_ANSWER = "key1145-recognisable-focus";
export const RECOGNISABLE_BUILT_NAME = "key1145-recognisable-routine";

/** Two live days, Monday and Thursday, for a person whose gear the golden library covers. */
export const twoDayAnswers: GoalAnswers = {
  goal: "aesthetic",
  focus: [],
  days_per_week: 2,
  session_minutes: 60,
  equipment: ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
  experience: "intermediate",
};

export const EARLIER_ROUTINE_ID = "88888888-8888-4888-8888-000000000001";

type StoredExercise = {
  id: string;
  position: number;
  exercise_id: string;
  target_sets: number;
  rep_min: number;
  rep_max: number;
  target_rir: number | null;
};

type StoredDay = {
  id: string;
  position: number;
  weekday: number | null;
  name: string;
  exercises: StoredExercise[];
};

export type StoredRoutine = {
  id: string;
  name: string;
  is_active: boolean;
  is_archived: boolean;
  activated_at: string | null;
  days: StoredDay[];
};

const saveBody = z.object({
  p_routine_id: z.string().nullable(),
  p_routine: z.object({ name: z.string() }),
  p_days: z.array(
    z.object({
      id: z.string().nullable(),
      weekday: z.number().nullable(),
      name: z.string(),
      exercises: z.array(
        z.object({
          exercise_id: z.string(),
          target_sets: z.number(),
          rep_min: z.number(),
          rep_max: z.number(),
          target_rir: z.number().nullable(),
        }),
      ),
    }),
  ),
});

const activateBody = z.object({ p_routine_id: z.string().nullable() });
const archiveBody = z.object({ is_archived: z.boolean() });

export type FakeOperation =
  "goal" | "library" | "active_routine" | "routine" | "session" | "save" | "activate" | "archive";

/**
 * A stand-in for everything building a routine from a goal touches, behind MSW, with the state a
 * database has: the current goal, the exercise library, the routines (one active at most, archived ones
 * refused as active), the session in progress, and a log of every request in order. Writes change the
 * state, so a test reads it back and asserts what the person is left with. `failOn` makes one operation
 * fail with a database error code that quotes a value, a number of times, and `goOffline` makes every
 * call fail as a connection that is down does. `editRoutine`, `activateDirectly` and `startSession`
 * change the state as another device would.
 */
export function installGoalRoutineFake(
  server: SetupServer,
  data: {
    answers?: GoalAnswers | null;
    routines?: StoredRoutine[];
    library?: readonly Record<string, unknown>[];
  } = {},
) {
  const goalRow = data.answers === null ? null : trainingGoalsRow(data.answers ?? twoDayAnswers);
  const library = data.library ?? goldenLibraryRows;
  const routines = new Map<string, StoredRoutine>(
    (data.routines ?? []).map((routine) => [routine.id, routine]),
  );
  const log: string[] = [];
  let activeSession: Record<string, unknown> | null = null;
  let counter = 0;
  let clock = 0;
  const failures: {
    operation: FakeOperation;
    code: string;
    remaining: number;
    /** The failure waits until more activations than this have taken effect, or applies at once when null. */
    afterActivations: number | null;
    /** Another routine that becomes the active one at the moment this failure is answered. */
    thenActivate: { id: string | null } | null;
  }[] = [];
  let activationCount = 0;
  const control: { offline: boolean; gate: Promise<void> | null } = { offline: false, gate: null };

  const nextId = (prefix: string) => {
    counter += 1;
    return `${prefix}-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
  };
  const nextMoment = () => {
    clock += 1;
    return `2026-12-05T10:00:${clock.toString().padStart(2, "0")}+00:00`;
  };

  const refuse = (operation: FakeOperation) => {
    log.push(operation);
    if (control.offline) {
      return HttpResponse.error();
    }
    const failure = failures.find(
      (candidate) =>
        candidate.operation === operation &&
        (candidate.afterActivations === null || activationCount > candidate.afterActivations),
    );
    if (failure !== undefined && failure.remaining > 0) {
      failure.remaining -= 1;
      if (failure.thenActivate !== null) {
        for (const routine of routines.values()) {
          routine.is_active = routine.id === failure.thenActivate.id;
        }
      }
      return postgrestError(400, failure.code, `failing row contains ${RECOGNISABLE_GOAL_ANSWER}`, {
        details: `Failing row contains ${RECOGNISABLE_BUILT_NAME}`,
      });
    }
    return null;
  };

  const columnsOf = (routine: StoredRoutine) => ({
    id: routine.id,
    name: routine.name,
    is_active: routine.is_active,
    is_archived: routine.is_archived,
    activated_at: routine.activated_at,
  });
  const muscleMapOf = (exerciseId: string) =>
    library.find((row) => row.id === exerciseId)?.exercise_muscles ?? [];
  const exerciseOf = (exerciseId: string) => {
    const row = library.find((candidate) => candidate.id === exerciseId);
    return {
      id: exerciseId,
      name: row?.name ?? `Exercise ${exerciseId}`,
      equipment: row?.equipment ?? "barbell",
      mechanic: row?.mechanic ?? "compound",
      exercise_muscles: muscleMapOf(exerciseId),
    };
  };
  const detailRow = (routine: StoredRoutine) => ({
    ...columnsOf(routine),
    routine_days: routine.days.map((day) => ({
      id: day.id,
      position: day.position,
      weekday: day.weekday,
      name: day.name,
      routine_exercises: day.exercises.map((exercise) => ({
        ...exercise,
        exercises: exerciseOf(exercise.exercise_id),
      })),
    })),
  });

  server.use(
    http.get(`${REST_URL}/training_goals`, ({ request }) => {
      const refusal = refuse("goal");
      return refusal ?? postgrestRows(request, goalRow === null ? [] : [goalRow]);
    }),
    http.get(`${REST_URL}/exercises`, ({ request }) => {
      const refusal = refuse("library");
      if (refusal !== null) {
        return refusal;
      }
      const filter = new URL(request.url).searchParams.get("equipment");
      const equipment = filter?.startsWith("in.(") ? filter.slice(4, -1).split(",") : null;
      return postgrestRows(
        request,
        library.filter((row) => equipment === null || equipment.includes(String(row.equipment))),
      );
    }),
    http.get(`${REST_URL}/workout_sessions`, ({ request }) => {
      const refusal = refuse("session");
      return refusal ?? postgrestRows(request, activeSession === null ? [] : [activeSession]);
    }),
    http.get(`${REST_URL}/routines`, ({ request }) => {
      const url = new URL(request.url);
      if (url.searchParams.get("is_active") === "eq.true") {
        const refusal = refuse("active_routine");
        const active = [...routines.values()].filter((routine) => routine.is_active);
        return (
          refusal ??
          postgrestRows(
            request,
            active.map((routine) => detailRow(routine)),
          )
        );
      }
      const refusal = refuse("routine");
      const id = url.searchParams.get("id")?.replace(/^eq\./, "") ?? "";
      const found = routines.get(id);
      return refusal ?? postgrestRows(request, found === undefined ? [] : [detailRow(found)]);
    }),
    http.patch(`${REST_URL}/routines`, async ({ request }) => {
      const body = archiveBody.parse(await request.clone().json());
      const id = new URL(request.url).searchParams.get("id")?.replace(/^eq\./, "") ?? "";
      await control.gate;
      const refusal = refuse("archive");
      if (refusal !== null) {
        return refusal;
      }
      log.push(`archive:${body.is_archived}`);
      const found = routines.get(id);
      if (found === undefined) {
        return postgrestRows(request, []);
      }
      if (body.is_archived && found.is_active) {
        return postgrestError(
          400,
          "23514",
          'new row for relation "routines" violates check constraint "routines_active_not_archived"',
        );
      }
      found.is_archived = body.is_archived;
      return postgrestRows(request, [columnsOf(found)]);
    }),
    http.post(`${REST_URL}/rpc/save_routine`, async ({ request }) => {
      const body = saveBody.parse(await request.clone().json());
      await control.gate;
      const refusal = refuse("save");
      if (refusal !== null) {
        return refusal;
      }
      const id = nextId("aaaaaaaa");
      routines.set(id, {
        id,
        name: body.p_routine.name,
        is_active: false,
        is_archived: false,
        activated_at: null,
        days: body.p_days.map((day, dayPosition) => ({
          id: nextId("cccccccc"),
          position: dayPosition,
          weekday: day.weekday,
          name: day.name,
          exercises: day.exercises.map((exercise, position) => ({
            id: nextId("dddddddd"),
            position,
            ...exercise,
          })),
        })),
      });
      return HttpResponse.json(id);
    }),
    http.post(`${REST_URL}/rpc/set_active_routine`, async ({ request }) => {
      const body = activateBody.parse(await request.clone().json());
      await control.gate;
      const refusal = refuse("activate");
      if (refusal !== null) {
        return refusal;
      }
      log.push(`activate:${body.p_routine_id ?? "none"}`);
      const target = body.p_routine_id === null ? undefined : routines.get(body.p_routine_id);
      if (body.p_routine_id !== null && target === undefined) {
        return postgrestError(400, "P0002", "routine not found");
      }
      if (target?.is_archived === true) {
        return postgrestError(400, "22023", "an archived routine cannot be made active");
      }
      activationCount += 1;
      for (const routine of routines.values()) {
        routine.is_active = false;
      }
      if (target !== undefined) {
        target.is_active = true;
        target.activated_at = nextMoment();
      }
      return new HttpResponse(null, { status: 204 });
    }),
  );

  const routineById = (id: string) => {
    const found = routines.get(id);
    if (found === undefined) {
      throw new Error(`The fake has no routine ${id}`);
    }
    return found;
  };

  return {
    routines,
    /** Every request in order: the operation read or written, and `activate:<id>` or `archive:<flag>` once a write took effect. */
    log,
    /** How many requests of this operation arrived. */
    count: (operation: FakeOperation) => log.filter((entry) => entry === operation).length,
    get requestCount() {
      return log.filter((entry) => !entry.includes(":")).length;
    },
    /** The routines that are active and live, which are at most one. */
    liveActive: () =>
      [...routines.values()].filter((routine) => routine.is_active && !routine.is_archived),
    /** The routines of the goal that are not archived. */
    live: () => [...routines.values()].filter((routine) => !routine.is_archived),
    routineById,
    failOn: (operation: FakeOperation, code: string, times = Number.POSITIVE_INFINITY) => {
      failures.push({
        operation,
        code,
        remaining: times,
        afterActivations: null,
        thenActivate: null,
      });
    },
    /**
     * The next activation fails, and at that moment this routine becomes the only active one, or none does
     * with null, as if the change landed (or another device made it) and the answer was lost.
     */
    failActivationWhileActivating: (code: string, becomesActiveId: string | null) => {
      failures.push({
        operation: "activate",
        code,
        remaining: 1,
        afterActivations: null,
        thenActivate: { id: becomesActiveId },
      });
    },
    /**
     * As `failOn`, but only for requests that arrive after the next activation has taken effect, so a
     * read-back of that activation fails while the change itself has landed.
     */
    failAfterNextActivation: (
      operation: FakeOperation,
      code: string,
      times = Number.POSITIVE_INFINITY,
    ) => {
      failures.push({
        operation,
        code,
        remaining: times,
        afterActivations: activationCount,
        thenActivate: null,
      });
    },
    goOffline: (offline = true) => {
      control.offline = offline;
    },
    holdWrites: () => {
      let open: () => void = () => undefined;
      control.gate = new Promise<void>((resolve) => {
        open = resolve;
      });
      return () => {
        control.gate = null;
        open();
      };
    },
    /** Another device renames the first day of the routine. */
    editRoutine: (id: string) => {
      const [day] = routineById(id).days;
      if (day !== undefined) {
        day.name = `${day.name} edited`;
      }
    },
    /** Another device makes this routine the active one. */
    activateDirectly: (id: string | null) => {
      for (const routine of routines.values()) {
        routine.is_active = routine.id === id;
      }
    },
    archiveDirectly: (id: string) => {
      routineById(id).is_archived = true;
    },
    startSession: () => {
      activeSession = {
        id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001",
        started_at: "2026-12-05T09:00:00+00:00",
        ended_at: null,
        local_date: "2026-12-05",
        routine_day_id: null,
        note: null,
        deleted_at: null,
        routine_days: null,
        workout_sets: [],
      };
    },
  };
}

/** A routine that was made active before, with one day and no exercise worth naming. */
export const earlierRoutine = (overrides: Partial<StoredRoutine> = {}): StoredRoutine => ({
  id: EARLIER_ROUTINE_ID,
  name: "key1145-earlier",
  is_active: true,
  is_archived: false,
  activated_at: "2026-11-01T09:00:00+00:00",
  days: [],
  ...overrides,
});

export type GoalRoutineFake = ReturnType<typeof installGoalRoutineFake>;
