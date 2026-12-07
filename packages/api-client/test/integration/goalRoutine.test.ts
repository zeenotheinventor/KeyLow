import { draftOfStoredRoutine, routineFingerprint } from "@keylow/core/training";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { findGlobalExercise } from "./support/training";
import { createTestUser, deleteCreatedTestUsers } from "./support/users";
import {
  buildRoutineFromGoal,
  checkUndoRoutineFromGoal,
  undoRoutineFromGoal,
} from "../../src/repos/goalRoutine";
import { getRoutine, listRoutines } from "../../src/repos/routines";
import { saveRoutine, setActiveRoutine } from "../../src/repos/routineWrites";
import { getActiveRoutine } from "../../src/repos/training";
import { saveTrainingGoals } from "../../src/repos/trainingGoals";

import type { SavedExercise } from "./support/training";
import type { TestUser } from "./support/users";
import type { RoutineBuilt } from "../../src/repos/goalRoutine";
import type { GoalAnswers } from "@keylow/core/training";

// Building a routine from the stored goal, making it active and taking it back, against the local stack
// with real user JWTs. Every user is new for its test and its rows go with it (on delete cascade), so
// nothing another session left on the shared stack can change a result. Every name this file writes is
// key1145- plus a random suffix. The global library comes from its migration, so these tests assert the
// shape of what was built (the days, the weekdays, the flags, every id live in the library) and never an
// exact exercise.

let globalExercise: SavedExercise;

beforeAll(async () => {
  globalExercise = await findGlobalExercise();
});

afterAll(async () => {
  await deleteCreatedTestUsers();
});

const answers: GoalAnswers = {
  goal: "aesthetic",
  focus: [],
  days_per_week: 3,
  session_minutes: 60,
  equipment: ["barbell", "dumbbell", "machine", "cable", "bodyweight"],
  experience: "intermediate",
};

const USER_SUITE = "key1145";

/** A new user with the goal saved. */
async function userWithGoal(goal: GoalAnswers = answers): Promise<TestUser> {
  const user = await createTestUser(USER_SUITE);
  await saveTrainingGoals(user.client, goal);
  return user;
}

/** An earlier routine of the user's own, made active, so a build replaces it. */
async function activateEarlierRoutine(user: TestUser): Promise<string> {
  const saved = await saveRoutine(user.client, {
    id: null,
    draft: {
      name: `key1145-earlier-${crypto.randomUUID()}`,
      days: [
        {
          id: null,
          weekday: 1,
          name: "key1145-day",
          exercises: [
            {
              exercise_id: globalExercise.id,
              target_sets: 3,
              rep_min: 8,
              rep_max: 12,
              target_rir: 2,
            },
          ],
        },
      ],
    },
  });
  await setActiveRoutine(user.client, saved.id);
  return saved.id;
}

async function buildFor(user: TestUser) {
  const result = await buildRoutineFromGoal(user.client);
  if (result.kind !== "built") {
    throw new Error(`The week should build, and it was ${result.kind}`);
  }
  const built: RoutineBuilt = {
    routineId: result.routine.id,
    previousActiveRoutineId: result.previousActiveRoutineId,
    fingerprint: result.fingerprint,
  };
  return { result, built };
}

const routineOf = async (user: TestUser, id: string) => {
  const routine = await getRoutine(user.client, id);
  if (routine === null) {
    throw new Error("The routine should exist");
  }
  return routine;
};

describe("building a routine from the stored goal", () => {
  it("should build the week, make it active, and shape it as the amendment says, for a person with no routine", async () => {
    const user = await userWithGoal();

    const { result } = await buildFor(user);

    expect(result.previousActiveRoutineId).toBeNull();
    expect(result.routine).toMatchObject({ is_active: true, is_archived: false });
    expect(result.routine.activated_at).not.toBeNull();
    expect(result.routine.days).toHaveLength(answers.days_per_week);
    expect(result.routine.days.map((day) => day.weekday)).toEqual([0, 2, 4]);
    const active = await getActiveRoutine(user.client);
    expect(active?.id).toBe(result.routine.id);
  });

  it("should plan only live exercises of the library, each at most once a day", async () => {
    const user = await userWithGoal();

    const { result } = await buildFor(user);

    for (const day of result.routine.days) {
      const ids = day.exercises.map((planned) => planned.exercise_id);
      expect(ids.length).toBeGreaterThan(0);
      expect(new Set(ids).size).toBe(ids.length);
      for (const planned of day.exercises) {
        expect(planned.exercise.equipment).toSatisfy((equipment: string) =>
          answers.equipment.some((owned) => owned === equipment),
        );
      }
    }
  });

  it("should leave the earlier active routine inactive and not archived, and name it", async () => {
    const user = await userWithGoal();
    const earlierId = await activateEarlierRoutine(user);

    const { result } = await buildFor(user);

    expect(result.previousActiveRoutineId).toBe(earlierId);
    const earlier = await routineOf(user, earlierId);
    expect(earlier).toMatchObject({ is_active: false, is_archived: false });
    const live = await listRoutines(user.client, { archived: false });
    expect(live.filter((routine) => routine.is_active).map((routine) => routine.id)).toEqual([
      result.routine.id,
    ]);
  });

  it("should give the same fingerprint when the same goal is built twice", async () => {
    const user = await userWithGoal();

    const first = await buildFor(user);
    const second = await buildFor(user);

    expect(second.built.routineId).not.toBe(first.built.routineId);
    expect(second.built.fingerprint).toBe(first.built.fingerprint);
  });

  it("should refuse with no_equipment and write nothing when the goal has no equipment", async () => {
    const user = await userWithGoal({ ...answers, equipment: [] });

    const result = await buildRoutineFromGoal(user.client);

    expect(result).toEqual({ kind: "cannot_build", refusal: { reason: "no_equipment" } });
    expect(await listRoutines(user.client, { archived: true })).toEqual([]);
  });

  it("should resolve no_goal for a person with no goal", async () => {
    const user = await createTestUser(USER_SUITE);

    expect(await buildRoutineFromGoal(user.client)).toEqual({ kind: "no_goal" });
  });
});

describe("Undo of a built routine", () => {
  it("should clear the active routine and archive the built one when there was none before", async () => {
    const user = await userWithGoal();
    const { built } = await buildFor(user);

    const result = await undoRoutineFromGoal(user.client, built);

    expect(result).toEqual({ kind: "undone", archived: true });
    expect(await getActiveRoutine(user.client)).toBeNull();
    expect(await routineOf(user, built.routineId)).toMatchObject({
      is_active: false,
      is_archived: true,
    });
  });

  it("should make the earlier routine active again with a new activation moment", async () => {
    const user = await userWithGoal();
    const earlierId = await activateEarlierRoutine(user);
    const before = (await routineOf(user, earlierId)).activated_at;
    const { built } = await buildFor(user);

    const result = await undoRoutineFromGoal(user.client, built);

    expect(result).toEqual({ kind: "undone", archived: true });
    const earlier = await routineOf(user, earlierId);
    expect(earlier.is_active).toBe(true);
    expect(earlier.activated_at).not.toBe(before);
    expect(earlier.activated_at).not.toBeNull();
    expect(await routineOf(user, built.routineId)).toMatchObject({
      is_active: false,
      is_archived: true,
    });
  });

  it("should be available straight after a build, and unavailable as edited once the routine was changed, changing nothing", async () => {
    const user = await userWithGoal();
    const { built, result } = await buildFor(user);
    expect(await checkUndoRoutineFromGoal(user.client, built)).toEqual({ kind: "available" });

    await saveRoutine(user.client, {
      id: built.routineId,
      draft: {
        ...draftOfStoredRoutine(result.routine),
        name: `key1145-edited-${crypto.randomUUID()}`,
      },
    });
    const edited = await routineOf(user, built.routineId);

    expect(await checkUndoRoutineFromGoal(user.client, built)).toEqual({
      kind: "unavailable",
      reason: "edited",
    });
    expect(await undoRoutineFromGoal(user.client, built)).toEqual({
      kind: "unavailable",
      reason: "edited",
    });
    expect(await routineOf(user, built.routineId)).toEqual(edited);
    expect(routineFingerprint(draftOfStoredRoutine(edited))).not.toBe(built.fingerprint);
  });
});
