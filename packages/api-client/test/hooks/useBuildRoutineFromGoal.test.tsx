import { onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { useBuildRoutineFromGoal } from "../../src/hooks/useBuildRoutineFromGoal";
import {
  EARLIER_ROUTINE_ID,
  RECOGNISABLE_BUILT_NAME,
  RECOGNISABLE_GOAL_ANSWER,
  earlierRoutine,
  installGoalRoutineFake,
  twoDayAnswers,
} from "../support/goalRoutine";
import { createWrapper } from "../support/wrapper";

import type { QueryClient } from "@tanstack/react-query";

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  server.resetHandlers();
  onlineManager.setOnline(true);
});
afterAll(() => {
  server.close();
});

const OTHER_ROUTINE = "88888888-8888-4888-8888-999999999999";

/** Every query family the plan reads, under literal keys, so renaming a key alone turns a test red. */
const FAMILIES = {
  "the Train home's reads": [
    ["training", "active-routine"],
    ["training", "week-sessions", "2026-11-30"],
    ["training", "has-logged-session"],
    ["training", "goals"],
  ],
  "the active routine": [["training", "active-routine"]],
  "the routines list and each routine": [
    ["training", "routines", false],
    ["training", "routine", OTHER_ROUTINE],
  ],
  "the week plan": [
    ["training", "week-sessions", "2026-11-30"],
    ["training", "sets", "2026-11-30"],
  ],
} as const;

const ALL_KEYS = [
  ["training", "active-routine"],
  ["training", "week-sessions", "2026-11-30"],
  ["training", "has-logged-session"],
  ["training", "goals"],
  ["training", "routines", false],
  ["training", "routine", OTHER_ROUTINE],
  ["training", "sets", "2026-11-30"],
] as const;

function seed(queryClient: QueryClient) {
  for (const key of ALL_KEYS) {
    queryClient.setQueryData(key, null);
  }
  return (key: readonly unknown[]) => queryClient.getQueryState(key)?.isInvalidated === true;
}

function setup(data: Parameters<typeof installGoalRoutineFake>[1] = {}) {
  const fake = installGoalRoutineFake(server, data);
  const { queryClient, wrapper } = createWrapper();
  const isStale = seed(queryClient);
  const { result } = renderHook(() => useBuildRoutineFromGoal(), { wrapper });
  return { fake, queryClient, isStale, result };
}

type Hook = ReturnType<typeof setup>["result"];

async function buildOk(result: Hook) {
  const outcome = await act(() => result.current.build());
  if (outcome.kind !== "built") {
    throw new Error(`The week should build, and it was ${outcome.kind}`);
  }
  return outcome;
}

const nothingStale = (isStale: (key: readonly unknown[]) => boolean) => {
  for (const key of ALL_KEYS) {
    expect(isStale(key)).toBe(false);
  }
};

describe("useBuildRoutineFromGoal build", () => {
  it("should answer built with the routine and no replaced routine for a person with none active", async () => {
    const { fake, result } = setup();

    const outcome = await buildOk(result);

    expect(outcome.replacedRoutineId).toBeNull();
    expect(outcome.routine).toMatchObject({ is_active: true });
    expect(outcome.routine.days).toHaveLength(twoDayAnswers.days_per_week);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([outcome.routine.id]);
  });

  it("should name the routine it replaced when one was active", async () => {
    const { result } = setup({ routines: [earlierRoutine()] });

    const outcome = await buildOk(result);

    expect(outcome.replacedRoutineId).toBe(EARLIER_ROUTINE_ID);
  });

  it("should put the built routine in the cache of its own screen", async () => {
    const { queryClient, result } = setup();

    const outcome = await buildOk(result);

    expect(queryClient.getQueryData(["training", "routine", outcome.routine.id])).toMatchObject({
      id: outcome.routine.id,
    });
  });

  it("should answer no_goal and write nothing for a person with no goal", async () => {
    const { fake, result } = setup({ answers: null });

    const outcome = await act(() => result.current.build());

    expect(outcome).toEqual({ kind: "no_goal" });
    expect(fake.count("save") + fake.count("activate")).toBe(0);
  });

  it("should answer cannot_build with the refusal and write nothing, and ask for no library with no equipment", async () => {
    const { fake, result } = setup({ answers: { ...twoDayAnswers, equipment: [] } });

    const outcome = await act(() => result.current.build());

    expect(outcome).toEqual({ kind: "cannot_build", refusal: { reason: "no_equipment" } });
    expect(fake.count("library")).toBe(0);
    expect(fake.count("save") + fake.count("activate")).toBe(0);
  });

  it("should answer offline and make no request when there is no connection", async () => {
    const { fake, result } = setup();
    onlineManager.setOnline(false);

    const outcome = await act(() => result.current.build());

    expect(outcome).toEqual({ kind: "offline" });
    expect(fake.requestCount).toBe(0);
  });

  it("should answer failed, with nothing of the error, when a call throws", async () => {
    const { fake, result } = setup();
    fake.failOn("save", "40001");

    const outcome = await act(() => result.current.build());

    expect(outcome).toEqual({ kind: "failed" });
    expect(JSON.stringify(outcome)).not.toContain(RECOGNISABLE_GOAL_ANSWER);
    expect(JSON.stringify(outcome)).not.toContain(RECOGNISABLE_BUILT_NAME);
  });

  it("should archive the saved routine when the activation fails, and a retry leaves exactly one live routine", async () => {
    const { fake, result } = setup();
    fake.failOn("activate", "40001", 1);

    const failed = await act(() => result.current.build());
    const retried = await act(() => result.current.build());

    expect(failed).toEqual({ kind: "failed" });
    expect(retried.kind).toBe("built");
    expect(fake.live()).toHaveLength(1);
    expect(fake.liveActive()).toHaveLength(1);
  });

  it("should answer built, and let undo work, when the activation landed and only its read-back failed", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    fake.failAfterNextActivation("routine", "XX000", 1);

    const built = await buildOk(result);
    const undone = await act(() => result.current.undo());

    expect(built.replacedRoutineId).toBe(EARLIER_ROUTINE_ID);
    expect(undone).toEqual({ kind: "undone" });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
    expect(fake.routineById(built.routine.id).is_archived).toBe(true);
  });

  it("should make one routine for two presses at once", async () => {
    const { fake, result } = setup();
    const release = fake.holdWrites();

    await act(async () => {
      const first = result.current.build();
      const second = result.current.build();
      await new Promise((resolve) => setTimeout(resolve, 50));
      release();
      await Promise.all([first, second]);
    });

    expect(fake.count("save")).toBe(1);
    expect(fake.live()).toHaveLength(1);
  });

  it("should say it is building while the write is pending, and not after", async () => {
    const { fake, result } = setup();
    const release = fake.holdWrites();
    expect(result.current.isBuilding).toBe(false);

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.build();
    });
    await waitFor(() => {
      expect(result.current.isBuilding).toBe(true);
    });
    release();
    await act(() => pending);

    await waitFor(() => {
      expect(result.current.isBuilding).toBe(false);
    });
  });
});

describe("useBuildRoutineFromGoal active routine entry", () => {
  const readActiveRoutine = (queryClient: QueryClient) =>
    queryClient.getQueryData(["training", "active-routine"]);

  it("should hold the built routine as the active routine straight after build, with no request to read it", async () => {
    const { fake, queryClient, result } = setup();

    const built = await buildOk(result);
    const requestsBefore = fake.requestCount;
    const cached = readActiveRoutine(queryClient);

    expect(cached).toMatchObject({ id: built.routine.id, name: built.routine.name });
    expect(fake.requestCount).toBe(requestsBefore);
  });

  it("should hold the built routine with its days and the muscles of each exercise, as the active read returns them", async () => {
    const { queryClient, result } = setup();

    const built = await buildOk(result);

    const cached = readActiveRoutine(queryClient);
    expect(cached).toMatchObject({
      days: built.routine.days.map((day) => ({
        id: day.id,
        name: day.name,
        exercises: day.exercises.map((planned) => ({ exercise_id: planned.exercise_id })),
      })),
    });
    expect(JSON.stringify(cached)).toContain('"muscles":[{');
  });

  it("should still mark the active routine stale so it is read again", async () => {
    const { queryClient, isStale, result } = setup();

    await buildOk(result);

    expect(readActiveRoutine(queryClient)).not.toBeUndefined();
    expect(isStale(["training", "active-routine"])).toBe(true);
  });

  it("should not let a read of the active routine that started before the build land afterwards and clear it", async () => {
    const { queryClient, result } = setup();
    let answerLate: () => void = () => undefined;
    const lateRead = queryClient.query({
      queryKey: ["training", "active-routine"],
      queryFn: () =>
        new Promise<null>((resolve) => {
          answerLate = () => {
            resolve(null);
          };
        }),
    });
    lateRead.catch(() => undefined);

    const built = await buildOk(result);
    answerLate();
    await Promise.resolve();

    expect(readActiveRoutine(queryClient)).toMatchObject({ id: built.routine.id });
  });

  it("should leave the entry as it was and still answer built when the read of the active routine fails", async () => {
    const { fake, queryClient, result } = setup();
    fake.failAfterNextActivation("active_routine", "XX000", 1);

    const outcome = await act(() => result.current.build());

    expect(outcome.kind).toBe("built");
    expect(readActiveRoutine(queryClient)).toBeNull();
  });

  it("should hold no active routine straight after an undo with none before the build", async () => {
    const { fake, queryClient, result } = setup();
    await buildOk(result);

    await act(() => result.current.undo());
    const requestsBefore = fake.requestCount;

    expect(readActiveRoutine(queryClient)).toBeNull();
    expect(fake.requestCount).toBe(requestsBefore);
  });

  it("should hold the earlier routine straight after an undo, with no request to read it", async () => {
    const { fake, queryClient, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);

    await act(() => result.current.undo());
    const requestsBefore = fake.requestCount;

    expect(readActiveRoutine(queryClient)).toMatchObject({ id: EARLIER_ROUTINE_ID });
    expect(fake.requestCount).toBe(requestsBefore);
  });

  it("should not touch the active routine when an undo is refused because a workout is open", async () => {
    const { fake, queryClient, result } = setup();
    const built = await buildOk(result);
    fake.startSession();

    await act(() => result.current.undo());

    expect(readActiveRoutine(queryClient)).toMatchObject({ id: built.routine.id });
  });
});

describe("useBuildRoutineFromGoal undo", () => {
  it("should answer nothing_to_undo before anything was built", async () => {
    const { fake, result } = setup();

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "nothing_to_undo" });
    expect(fake.requestCount).toBe(0);
  });

  it("should clear the active routine and archive the built one, and then have nothing left to undo", async () => {
    const { fake, result } = setup();
    const built = await buildOk(result);

    const outcome = await act(() => result.current.undo());
    const again = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "undone" });
    expect(again).toEqual({ kind: "nothing_to_undo" });
    expect(fake.liveActive()).toEqual([]);
    expect(fake.routineById(built.routine.id).is_archived).toBe(true);
  });

  it("should make the earlier routine active again", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);

    await act(() => result.current.undo());

    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
  });

  it("should undo the last built outcome, so a second build is the one undone", async () => {
    const { fake, result } = setup();
    const first = await buildOk(result);
    const second = await buildOk(result);

    await act(() => result.current.undo());

    expect(fake.routineById(second.routine.id).is_archived).toBe(true);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([first.routine.id]);
  });

  it("should undo only what its own instance built", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    const { wrapper } = createWrapper();
    const other = renderHook(() => useBuildRoutineFromGoal(), { wrapper });

    const outcome = await act(() => other.result.current.undo());

    expect(outcome).toEqual({ kind: "nothing_to_undo" });
    expect(fake.liveActive()).toHaveLength(1);
  });

  it("should answer unavailable with workout_in_progress while a session is open", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.startSession();

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "unavailable", reason: "workout_in_progress" });
  });

  it("should answer unavailable with other_active when another routine was made active", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);
    fake.activateDirectly(EARLIER_ROUTINE_ID);

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "unavailable", reason: "other_active" });
  });

  it("should answer unavailable with edited when the routine was changed", async () => {
    const { fake, result } = setup();
    const built = await buildOk(result);
    fake.editRoutine(built.routine.id);

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "unavailable", reason: "edited" });
  });

  it("should answer unavailable with previous_unavailable when the earlier routine was archived meanwhile", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);
    fake.archiveDirectly(EARLIER_ROUTINE_ID);

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "unavailable", reason: "previous_unavailable" });
  });

  it("should keep the built routine to undo after an unavailable answer", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.startSession();
    await act(() => result.current.undo());
    fake.log.length = 0;

    const check = await act(() => result.current.checkUndo());

    expect(check).toEqual({ kind: "unavailable", reason: "workout_in_progress" });
  });

  it("should answer offline and make no request without a connection", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.log.length = 0;
    onlineManager.setOnline(false);

    const outcome = await act(() => result.current.undo());

    expect(outcome).toEqual({ kind: "offline" });
    expect(fake.requestCount).toBe(0);
  });

  it("should answer failed, keeping the built routine to undo again, when a call throws", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);
    fake.failOn("activate", "40001", 1);

    const failed = await act(() => result.current.undo());
    const retried = await act(() => result.current.undo());

    expect(failed).toEqual({ kind: "failed" });
    expect(retried).toEqual({ kind: "undone" });
  });

  it("should say it is undoing while the write is pending", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    const release = fake.holdWrites();

    let pending: Promise<unknown> = Promise.resolve();
    act(() => {
      pending = result.current.undo();
    });
    await waitFor(() => {
      expect(result.current.isUndoing).toBe(true);
    });
    release();
    await act(() => pending);

    await waitFor(() => {
      expect(result.current.isUndoing).toBe(false);
    });
  });
});

describe("useBuildRoutineFromGoal checkUndo", () => {
  it("should answer nothing_to_undo before anything was built, with no request", async () => {
    const { fake, result } = setup();

    expect(await act(() => result.current.checkUndo())).toEqual({ kind: "nothing_to_undo" });
    expect(fake.requestCount).toBe(0);
  });

  it("should answer available straight after a build, writing nothing and refreshing nothing", async () => {
    const { fake, queryClient, result } = setup();
    await buildOk(result);
    const isStale = seed(queryClient);
    const writesBefore = fake.count("save") + fake.count("activate") + fake.count("archive");

    const check = await act(() => result.current.checkUndo());

    expect(check).toEqual({ kind: "available" });
    expect(fake.count("save") + fake.count("activate") + fake.count("archive")).toBe(writesBefore);
    nothingStale(isStale);
  });

  it("should answer unavailable with edited, with no write and no refresh", async () => {
    const { fake, queryClient, result } = setup();
    const built = await buildOk(result);
    fake.editRoutine(built.routine.id);
    const isStale = seed(queryClient);

    expect(await act(() => result.current.checkUndo())).toEqual({
      kind: "unavailable",
      reason: "edited",
    });
    nothingStale(isStale);
    expect(fake.count("archive")).toBe(0);
  });

  it("should answer unavailable with other_active", async () => {
    const { fake, result } = setup({ routines: [earlierRoutine()] });
    await buildOk(result);
    fake.activateDirectly(EARLIER_ROUTINE_ID);

    expect(await act(() => result.current.checkUndo())).toEqual({
      kind: "unavailable",
      reason: "other_active",
    });
  });

  it("should answer unavailable with workout_in_progress", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.startSession();

    expect(await act(() => result.current.checkUndo())).toEqual({
      kind: "unavailable",
      reason: "workout_in_progress",
    });
  });

  it("should answer offline and make no request without a connection", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.log.length = 0;
    onlineManager.setOnline(false);

    expect(await act(() => result.current.checkUndo())).toEqual({ kind: "offline" });
    expect(fake.requestCount).toBe(0);
  });

  it("should answer failed when a read throws", async () => {
    const { fake, result } = setup();
    await buildOk(result);
    fake.failOn("session", "XX000");

    expect(await act(() => result.current.checkUndo())).toEqual({ kind: "failed" });
  });
});

describe("useBuildRoutineFromGoal cache", () => {
  const outcomes = {
    built: async (hook: ReturnType<typeof setup>) => {
      await act(() => hook.result.current.build());
    },
    undone: async (hook: ReturnType<typeof setup>) => {
      await act(() => hook.result.current.build());
      for (const key of ALL_KEYS) {
        hook.queryClient.setQueryData(key, null);
      }
      await act(() => hook.result.current.undo());
    },
    "a failed build": async (hook: ReturnType<typeof setup>) => {
      hook.fake.failOn("save", "40001");
      await act(() => hook.result.current.build());
    },
    "a failed undo": async (hook: ReturnType<typeof setup>) => {
      await act(() => hook.result.current.build());
      for (const key of ALL_KEYS) {
        hook.queryClient.setQueryData(key, null);
      }
      hook.fake.failOn("activate", "40001");
      await act(() => hook.result.current.undo());
    },
  };

  for (const [family, familyKeys] of Object.entries(FAMILIES)) {
    for (const [outcomeName, reach] of Object.entries(outcomes)) {
      it(`should mark ${family} stale after ${outcomeName}`, async () => {
        const hook = setup({ routines: [earlierRoutine()] });

        await reach(hook);

        for (const key of familyKeys) {
          expect(hook.isStale(key)).toBe(true);
        }
      });
    }
  }

  it.each([
    [
      "offline",
      async (hook: ReturnType<typeof setup>) => {
        onlineManager.setOnline(false);
        await act(() => hook.result.current.build());
      },
    ],
    [
      "no_goal",
      async (hook: ReturnType<typeof setup>) => {
        await act(() => hook.result.current.build());
      },
    ],
  ])("should mark nothing stale after %s", async (name, reach) => {
    const hook = setup(name === "no_goal" ? { answers: null } : {});

    await reach(hook);

    nothingStale(hook.isStale);
  });

  it("should mark nothing stale after cannot_build", async () => {
    const hook = setup({ answers: { ...twoDayAnswers, equipment: [] } });

    await act(() => hook.result.current.build());

    nothingStale(hook.isStale);
  });

  it("should mark nothing stale after an unavailable undo during a workout, which says nothing about the cache", async () => {
    const hook = setup();
    await buildOk(hook.result);
    const isStale = seed(hook.queryClient);
    hook.fake.startSession();

    expect(await act(() => hook.result.current.undo())).toEqual({
      kind: "unavailable",
      reason: "workout_in_progress",
    });

    nothingStale(isStale);
  });

  it("should mark every training family stale after an unavailable undo with other_active, since the cache is out of date", async () => {
    const hook = setup({ routines: [earlierRoutine()] });
    await buildOk(hook.result);
    hook.fake.activateDirectly(EARLIER_ROUTINE_ID);
    const isStale = seed(hook.queryClient);

    expect(await act(() => hook.result.current.undo())).toEqual({
      kind: "unavailable",
      reason: "other_active",
    });

    for (const key of ALL_KEYS) {
      expect(isStale(key)).toBe(true);
    }
  });

  it("should mark every training family stale after an unavailable undo with edited", async () => {
    const hook = setup();
    const built = await buildOk(hook.result);
    hook.fake.editRoutine(built.routine.id);
    const isStale = seed(hook.queryClient);

    expect(await act(() => hook.result.current.undo())).toEqual({
      kind: "unavailable",
      reason: "edited",
    });

    for (const key of ALL_KEYS) {
      expect(isStale(key)).toBe(true);
    }
  });

  it("should mark every training family stale after an unavailable undo with previous_unavailable", async () => {
    const hook = setup({ routines: [earlierRoutine()] });
    await buildOk(hook.result);
    hook.fake.archiveDirectly(EARLIER_ROUTINE_ID);
    const isStale = seed(hook.queryClient);

    expect(await act(() => hook.result.current.undo())).toEqual({
      kind: "unavailable",
      reason: "previous_unavailable",
    });

    for (const key of ALL_KEYS) {
      expect(isStale(key)).toBe(true);
    }
  });
});
