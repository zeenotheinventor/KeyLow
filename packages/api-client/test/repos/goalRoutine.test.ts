import { draftOfStoredRoutine, routineFingerprint } from "@keylow/core/training";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { RoutineBuildError } from "../../src/errors";
import {
  buildRoutineFromGoal,
  checkUndoRoutineFromGoal,
  undoRoutineFromGoal,
} from "../../src/repos/goalRoutine";
import { createTestClient } from "../createTestClient";
import {
  EARLIER_ROUTINE_ID,
  RECOGNISABLE_BUILT_NAME,
  RECOGNISABLE_GOAL_ANSWER,
  earlierRoutine,
  installGoalRoutineFake,
  twoDayAnswers,
} from "../support/goalRoutine";
import { goldenLibraryRows } from "../support/goldenLibraryRows";

import type { RoutineBuilt } from "../../src/repos/goalRoutine";
import type { GoalRoutineFake } from "../support/goalRoutine";

const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

const rejectionOf = async (call: Promise<unknown>): Promise<unknown> => {
  try {
    await call;
  } catch (error) {
    return error;
  }
  return null;
};

const writesOf = (fake: GoalRoutineFake) =>
  fake.count("save") + fake.count("activate") + fake.count("archive");

/** Builds for the goal the fake holds and hands back what Undo needs, failing the test when it does not build. */
async function buildFor(fake: GoalRoutineFake): Promise<RoutineBuilt> {
  const result = await buildRoutineFromGoal(createTestClient());
  if (result.kind !== "built") {
    throw new Error(`The week should build, and it was ${result.kind} (${fake.log.join(",")})`);
  }
  return {
    routineId: result.routine.id,
    previousActiveRoutineId: result.previousActiveRoutineId,
    fingerprint: result.fingerprint,
  };
}

describe("buildRoutineFromGoal", () => {
  it("should resolve no_goal and write nothing when the person has no goal", async () => {
    const fake = installGoalRoutineFake(server, { answers: null });

    const result = await buildRoutineFromGoal(createTestClient());

    expect(result).toEqual({ kind: "no_goal" });
    expect(fake.log).toEqual(["goal"]);
  });

  it("should refuse with no_equipment, write nothing and not ask for the library, when the goal has no equipment", async () => {
    const fake = installGoalRoutineFake(server, { answers: { ...twoDayAnswers, equipment: [] } });

    const result = await buildRoutineFromGoal(createTestClient());

    expect(result).toEqual({ kind: "cannot_build", refusal: { reason: "no_equipment" } });
    expect(fake.count("library")).toBe(0);
    expect(writesOf(fake)).toBe(0);
  });

  it("should refuse with no_exercises and write nothing when the library holds none of the equipment", async () => {
    const fake = installGoalRoutineFake(server, { library: [] });

    const result = await buildRoutineFromGoal(createTestClient());

    expect(result).toEqual({ kind: "cannot_build", refusal: { reason: "no_exercises" } });
    expect(writesOf(fake)).toBe(0);
  });

  it("should refuse with day_without_exercises and write nothing when a day of the week cannot be filled", async () => {
    const [onlyArmExercise] = goldenLibraryRows.filter((row) => row.equipment === "dumbbell");
    const fake = installGoalRoutineFake(server, {
      answers: { ...twoDayAnswers, days_per_week: 4, equipment: ["dumbbell"] },
      library: onlyArmExercise === undefined ? [] : [{ ...onlyArmExercise, equipment: "dumbbell" }],
    });

    const result = await buildRoutineFromGoal(createTestClient());

    expect(result).toMatchObject({
      kind: "cannot_build",
      refusal: { reason: "day_without_exercises" },
    });
    expect(writesOf(fake)).toBe(0);
  });

  it("should save the week and make it active for a person with no active routine", async () => {
    const fake = installGoalRoutineFake(server);

    const result = await buildRoutineFromGoal(createTestClient());

    if (result.kind !== "built") {
      throw new Error("The week should build");
    }
    expect(result.previousActiveRoutineId).toBeNull();
    expect(result.routine).toMatchObject({ is_active: true, is_archived: false });
    expect(result.routine.activated_at).not.toBeNull();
    expect(result.routine.days.map((day) => day.weekday)).toEqual([0, 3]);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([result.routine.id]);
    expect(fake.log.filter((entry) => ["save", "activate"].includes(entry))).toEqual([
      "save",
      "activate",
    ]);
  });

  it("should read the goal, then the active routine, then the library, before any write", async () => {
    const fake = installGoalRoutineFake(server);

    await buildRoutineFromGoal(createTestClient());

    expect(fake.log.slice(0, 4)).toEqual(["goal", "active_routine", "library", "save"]);
  });

  it("should give the fingerprint of the stored routine, read the way the assistant reads it back", async () => {
    installGoalRoutineFake(server);

    const result = await buildRoutineFromGoal(createTestClient());

    if (result.kind !== "built") {
      throw new Error("The week should build");
    }
    expect(result.fingerprint).toBe(routineFingerprint(draftOfStoredRoutine(result.routine)));
  });

  it("should keep the earlier active routine as inactive and not archived, and name it", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });

    const result = await buildRoutineFromGoal(createTestClient());

    if (result.kind !== "built") {
      throw new Error("The week should build");
    }
    expect(result.previousActiveRoutineId).toBe(EARLIER_ROUTINE_ID);
    expect(fake.routineById(EARLIER_ROUTINE_ID)).toMatchObject({
      is_active: false,
      is_archived: false,
    });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([result.routine.id]);
  });

  it("should build the same week twice for the same goal and library", async () => {
    installGoalRoutineFake(server);

    const first = await buildRoutineFromGoal(createTestClient());
    const second = await buildRoutineFromGoal(createTestClient());

    if (first.kind !== "built" || second.kind !== "built") {
      throw new Error("Both weeks should build");
    }
    expect(second.fingerprint).toBe(first.fingerprint);
    expect(second.routine.id).not.toBe(first.routine.id);
  });

  describe("when the activation fails after the save landed", () => {
    it("should archive the saved routine, leave the earlier one active and throw a RoutineBuildError for the activate step", async () => {
      const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
      fake.failOn("activate", "40001");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toBeInstanceOf(RoutineBuildError);
      expect(error).toMatchObject({ step: "activate", leftover: false });
      expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
      expect(fake.live().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
      expect(fake.count("archive")).toBe(1);
    });

    it("should say the routine was left behind when the archive fails too, and still throw", async () => {
      const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
      fake.failOn("activate", "40001");
      fake.failOn("archive", "08006");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ step: "activate", leftover: true });
      expect(fake.live()).toHaveLength(2);
      expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
    });

    it("should not retry the activation or the archive inside the function", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failOn("activate", "40001");
      fake.failOn("archive", "08006");

      await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(fake.count("activate")).toBe(1);
      expect(fake.count("archive")).toBe(1);
    });

    it("should answer built, and archive nothing, when the activation landed and only its read-back failed", async () => {
      const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
      fake.failAfterNextActivation("routine", "XX000", 1);

      const result = await buildRoutineFromGoal(createTestClient());

      if (result.kind !== "built") {
        throw new Error(`The activation landed, so it should be built, and it was ${result.kind}`);
      }
      expect(result.previousActiveRoutineId).toBe(EARLIER_ROUTINE_ID);
      expect(result.routine).toMatchObject({ is_active: true, is_archived: false });
      expect(result.fingerprint).toBe(routineFingerprint(draftOfStoredRoutine(result.routine)));
      expect(fake.count("archive")).toBe(0);
      expect(fake.liveActive().map((routine) => routine.id)).toEqual([result.routine.id]);
      expect(
        fake
          .live()
          .map((routine) => routine.id)
          .sort(),
      ).toEqual([EARLIER_ROUTINE_ID, result.routine.id].sort());
    });

    it("should throw the activate step with no leftover, and archive nothing, when the read-back and the second read both fail", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failAfterNextActivation("routine", "XX000");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ step: "activate", leftover: false });
      expect(fake.count("archive")).toBe(0);
      expect(fake.liveActive()).toHaveLength(1);
    });

    it("should not call it a leftover when the activation landed, the diagnosing read failed and the archive was refused as active", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failAfterNextActivation("routine", "XX000");
      fake.failAfterNextActivation("active_routine", "XX000");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ step: "activate", leftover: false });
      expect(fake.count("archive")).toBe(1);
      expect(fake.liveActive()).toHaveLength(1);
      expect(fake.liveActive()[0]?.is_archived).toBe(false);
    });

    it("should say a leftover when nothing could be read and the archive failed for another reason", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failAfterNextActivation("routine", "XX000");
      fake.failAfterNextActivation("active_routine", "XX000");
      fake.failOn("archive", "08006");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ step: "activate", leftover: true });
    });

    it("should still archive and throw when the diagnosing read of the active routine fails", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failOn("activate", "40001");
      fake.failAfterNextActivation("active_routine", "XX000");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ step: "activate", leftover: false });
      expect(fake.count("archive")).toBe(1);
    });

    it("should leave exactly one live routine from the goal after a retry that succeeds", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failOn("activate", "40001", 1);

      await rejectionOf(buildRoutineFromGoal(createTestClient()));
      const retry = await buildRoutineFromGoal(createTestClient());

      expect(retry.kind).toBe("built");
      expect(fake.live()).toHaveLength(1);
      expect(fake.liveActive()).toHaveLength(1);
    });
  });

  describe("failures", () => {
    it("should throw the save step, with no leftover, when the save fails, and archive nothing", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failOn("save", "40001");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      expect(error).toMatchObject({ name: "RoutineBuildError", step: "save", leftover: false });
      expect(fake.count("archive")).toBe(0);
      expect(fake.count("activate")).toBe(0);
    });

    it.each(["goal", "active_routine", "library"] as const)(
      "should throw the read step and write nothing when the %s read fails",
      async (operation) => {
        const fake = installGoalRoutineFake(server);
        fake.failOn(operation, "XX000");

        const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

        expect(error).toMatchObject({ step: "read", leftover: false });
        expect(writesOf(fake)).toBe(0);
      },
    );

    it("should hold the step, the flag and the code only, never an answer, a name or a database message", async () => {
      const fake = installGoalRoutineFake(server);
      fake.failOn("activate", "40001");
      fake.failOn("archive", "08006");

      const error = await rejectionOf(buildRoutineFromGoal(createTestClient()));

      const text = JSON.stringify({
        message: error instanceof Error ? error.message : null,
        cause: error instanceof Error ? error.cause : null,
        error,
      });
      expect(text).toContain("40001");
      expect(text).not.toContain(RECOGNISABLE_GOAL_ANSWER);
      expect(text).not.toContain(RECOGNISABLE_BUILT_NAME);
      expect(text).not.toContain("failing row");
    });
  });
});

describe("undoRoutineFromGoal", () => {
  it("should clear the active routine and archive the built one when there was no earlier routine", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: true });
    expect(fake.liveActive()).toEqual([]);
    expect(fake.routineById(built.routineId).is_archived).toBe(true);
  });

  it("should make the earlier routine active again, with a new activation moment, and archive the built one", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const before = fake.routineById(EARLIER_ROUTINE_ID).activated_at;
    const built = await buildFor(fake);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: true });
    const earlier = fake.routineById(EARLIER_ROUTINE_ID);
    expect(earlier.is_active).toBe(true);
    expect(earlier.activated_at).not.toBe(before);
    expect(fake.routineById(built.routineId)).toMatchObject({
      is_active: false,
      is_archived: true,
    });
  });

  it("should restore the earlier routine in the same call that clears the built one", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.log.length = 0;

    await undoRoutineFromGoal(createTestClient(), built);

    expect(fake.log.filter((entry) => entry.includes(":"))).toEqual([
      `activate:${EARLIER_ROUTINE_ID}`,
      "archive:true",
    ]);
  });

  it("should resolve undone with archived false when only the last archive fails, the earlier routine already back", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.failOn("archive", "08006");

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: false });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
    expect(fake.routineById(built.routineId).is_archived).toBe(false);
  });

  it("should be unavailable with workout_in_progress, and write nothing, while a session is open", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.startSession();
    const writesBefore = writesOf(fake);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "workout_in_progress" });
    expect(writesOf(fake)).toBe(writesBefore);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([built.routineId]);
  });

  it("should be unavailable with other_active, and write nothing, when another routine was made active", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.activateDirectly(EARLIER_ROUTINE_ID);
    const writesBefore = writesOf(fake);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "other_active" });
    expect(writesOf(fake)).toBe(writesBefore);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
  });

  it("should be unavailable with other_active when no routine is active any more", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.activateDirectly(null);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "other_active" });
  });

  it("should be unavailable with edited, and write nothing, when the built routine was changed", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.editRoutine(built.routineId);
    const writesBefore = writesOf(fake);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "edited" });
    expect(writesOf(fake)).toBe(writesBefore);
    expect(fake.routineById(built.routineId)).toMatchObject({
      is_active: true,
      is_archived: false,
    });
  });

  it("should be unavailable with previous_unavailable, changing nothing, when the earlier routine was archived meanwhile", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.archiveDirectly(EARLIER_ROUTINE_ID);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "previous_unavailable" });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([built.routineId]);
    expect(fake.routineById(built.routineId).is_archived).toBe(false);
    expect(fake.count("archive")).toBe(0);
  });

  it("should be unavailable with previous_unavailable when the earlier routine is gone", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.routines.delete(EARLIER_ROUTINE_ID);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "unavailable", reason: "previous_unavailable" });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([built.routineId]);
  });

  it("should throw, with the built routine still active, when the restoring call fails for any other reason", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.failOn("activate", "40001");

    const error = await rejectionOf(undoRoutineFromGoal(createTestClient(), built));

    expect(error).toMatchObject({ message: "Could not make the routine active (40001)" });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([built.routineId]);
    expect(fake.count("archive")).toBe(0);
  });

  it("should answer undone and archive the built routine when the restore landed and only its read-back failed", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.failAfterNextActivation("routine", "XX000");

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: true });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
    expect(fake.routineById(built.routineId).is_archived).toBe(true);
  });

  it("should throw and archive nothing when the restore failed and a third routine is the active one", async () => {
    const third = earlierRoutine({ id: "88888888-8888-4888-8888-000000000003", is_active: false });
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine(), third] });
    const built = await buildFor(fake);
    fake.failActivationWhileActivating("40001", third.id);

    const error = await rejectionOf(undoRoutineFromGoal(createTestClient(), built));

    expect(error).toMatchObject({ message: "Could not make the routine active (40001)" });
    expect(fake.count("archive")).toBe(0);
    expect(fake.routineById(built.routineId).is_archived).toBe(false);
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([third.id]);
  });

  it("should answer undone when the restore cleared the active routine, there was none before, and only its answer was lost", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.failActivationWhileActivating("08006", null);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: true });
    expect(fake.liveActive()).toEqual([]);
    expect(fake.routineById(built.routineId).is_archived).toBe(true);
  });

  it("should answer undone when the earlier routine is the active one again and only the answer was lost", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.failActivationWhileActivating("08006", EARLIER_ROUTINE_ID);

    const result = await undoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "undone", archived: true });
    expect(fake.liveActive().map((routine) => routine.id)).toEqual([EARLIER_ROUTINE_ID]);
  });

  it("should throw, archiving nothing, when the restore's read-back fails and the diagnosing read fails too", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.failAfterNextActivation("routine", "XX000");
    fake.failAfterNextActivation("active_routine", "XX000");

    const error = await rejectionOf(undoRoutineFromGoal(createTestClient(), built));

    expect(error).toBeInstanceOf(Error);
    expect(fake.count("archive")).toBe(0);
  });

  it.each(["session", "active_routine", "routine"] as const)(
    "should throw and write nothing when the %s read of its checks fails",
    async (operation) => {
      const fake = installGoalRoutineFake(server);
      const built = await buildFor(fake);
      const writesBefore = writesOf(fake);
      fake.failOn(operation, "XX000");

      const error = await rejectionOf(undoRoutineFromGoal(createTestClient(), built));

      expect(error).toBeInstanceOf(Error);
      expect(writesOf(fake)).toBe(writesBefore);
    },
  );
});

describe("checkUndoRoutineFromGoal", () => {
  it("should be available straight after a build, and write nothing", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    const writesBefore = writesOf(fake);

    const result = await checkUndoRoutineFromGoal(createTestClient(), built);

    expect(result).toEqual({ kind: "available" });
    expect(writesOf(fake)).toBe(writesBefore);
  });

  it("should be unavailable with workout_in_progress while a session is open", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.startSession();

    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "unavailable",
      reason: "workout_in_progress",
    });
  });

  it("should be unavailable with other_active when another routine was made active", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.activateDirectly(EARLIER_ROUTINE_ID);

    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "unavailable",
      reason: "other_active",
    });
  });

  it("should be unavailable with edited when the built routine was changed", async () => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    fake.editRoutine(built.routineId);

    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "unavailable",
      reason: "edited",
    });
  });

  it("should not see previous_unavailable, which only the restoring call finds", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.archiveDirectly(EARLIER_ROUTINE_ID);

    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "available",
    });
  });

  it("should give the reason of the first check that stops it, a session before another active routine before an edit", async () => {
    const fake = installGoalRoutineFake(server, { routines: [earlierRoutine()] });
    const built = await buildFor(fake);
    fake.editRoutine(built.routineId);
    fake.activateDirectly(EARLIER_ROUTINE_ID);
    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "unavailable",
      reason: "other_active",
    });

    fake.startSession();
    expect(await checkUndoRoutineFromGoal(createTestClient(), built)).toEqual({
      kind: "unavailable",
      reason: "workout_in_progress",
    });
  });

  it.each([
    [
      "workout_in_progress",
      (fake: GoalRoutineFake) => {
        fake.startSession();
      },
    ],
    [
      "other_active",
      (fake: GoalRoutineFake) => {
        fake.activateDirectly(null);
      },
    ],
    [
      "edited",
      (fake: GoalRoutineFake, built: RoutineBuilt) => {
        fake.editRoutine(built.routineId);
      },
    ],
  ] as const)("should answer %s exactly as the Undo does", async (reason, change) => {
    const fake = installGoalRoutineFake(server);
    const built = await buildFor(fake);
    change(fake, built);

    const checked = await checkUndoRoutineFromGoal(createTestClient(), built);
    const undone = await undoRoutineFromGoal(createTestClient(), built);

    expect(checked).toEqual({ kind: "unavailable", reason });
    expect(undone).toEqual({ kind: "unavailable", reason });
  });
});
