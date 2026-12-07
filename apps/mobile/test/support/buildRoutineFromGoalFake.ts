import { useState } from "react";

import type { BuildOutcome, UndoCheck, UndoOutcome, RoutineDetail } from "@keylow/api-client";

/**
 * A stand-in for `useBuildRoutineFromGoal`, faked at the module boundary as the hook's own tests fake the
 * network. A test sets what each call answers, and reads how often it was called. A pending call is what
 * `isBuilding` and `isUndoing` say, as the real hook's mutations do. It does not join a second call to the
 * first, so a test that presses twice at once proves the screen's own guard.
 */
export const buildRoutineFake = {
  build: jest.fn<Promise<BuildOutcome>, []>(),
  undo: jest.fn<Promise<UndoOutcome>, []>(),
  checkUndo: jest.fn<Promise<UndoCheck>, []>(),
  /** How many times the hook was mounted, so a test can tell that the flow holds one build and not one for each screen. */
  mountedInstances: 0,
};

/** The state every test starts from: a build that lands, an Undo that lands and an Undo that is available. */
export function resetBuildRoutineFake(): void {
  buildRoutineFake.mountedInstances = 0;
  buildRoutineFake.build.mockReset();
  buildRoutineFake.build.mockResolvedValue({
    kind: "built",
    routine: builtRoutineFixture(),
    replacedRoutineId: null,
  });
  buildRoutineFake.undo.mockReset();
  buildRoutineFake.undo.mockResolvedValue({ kind: "undone" });
  buildRoutineFake.checkUndo.mockReset();
  buildRoutineFake.checkUndo.mockResolvedValue({ kind: "available" });
}

function usePendingCalls<Outcome>(call: () => Promise<Outcome>) {
  const [pendingCount, setPendingCount] = useState(0);
  const run = async () => {
    setPendingCount((count) => count + 1);
    try {
      return await call();
    } finally {
      setPendingCount((count) => count - 1);
    }
  };

  return { run, isPending: pendingCount > 0 };
}

export function useBuildRoutineFromGoalMock() {
  useState(() => {
    buildRoutineFake.mountedInstances += 1;
  });
  const building = usePendingCalls(() => buildRoutineFake.build());
  const undoing = usePendingCalls(() => buildRoutineFake.undo());

  return {
    build: building.run,
    undo: undoing.run,
    checkUndo: () => buildRoutineFake.checkUndo(),
    isBuilding: building.isPending,
    isUndoing: undoing.isPending,
  };
}

const compoundTarget = { target_sets: 3, rep_min: 8, rep_max: 10, target_rir: 2 };
const isolationTarget = { target_sets: 3, rep_min: 12, rep_max: 15, target_rir: 1 };

type Planned = readonly [name: string, target: typeof compoundTarget];

const day = (id: string, weekday: number, name: string, planned: readonly Planned[]) => ({
  id: `day-${id}`,
  position: weekday,
  weekday,
  name,
  exercises: planned.map(([exerciseName, target], index) => ({
    id: `planned-${id}-${index}`,
    position: index,
    exercise_id: `exercise-${id}-${index}`,
    ...target,
    exercise: {
      id: `exercise-${id}-${index}`,
      name: exerciseName,
      equipment: "dumbbell" as const,
    },
  })),
});

/**
 * The routine of the boards, the invented sample: Upper lower and full body, three days on Monday, Wednesday and
 * Friday, four exercises a day. The ids are made up.
 */
export function builtRoutineFixture(name = "Upper lower and full body"): RoutineDetail {
  return {
    id: "routine-built",
    name,
    is_active: true,
    is_archived: false,
    activated_at: "2026-12-05T08:00:00Z",
    days: [
      day("upper", 0, "Upper", [
        ["Dumbbell Bench Press", compoundTarget],
        ["Seated Cable Rows", compoundTarget],
        ["Dumbbell Shoulder Press", compoundTarget],
        ["Wide-Grip Lat Pulldown", compoundTarget],
      ]),
      day("lower", 2, "Lower", [
        ["Barbell Squat", compoundTarget],
        ["Barbell Hip Thrust", compoundTarget],
        ["Romanian Deadlift", compoundTarget],
        ["Seated Leg Curl", isolationTarget],
      ]),
      day("full", 4, "Full body", [
        ["Incline Dumbbell Press", compoundTarget],
        ["One-Arm Dumbbell Row", compoundTarget],
        ["Hack Squat", compoundTarget],
        ["Side Lateral Raise", isolationTarget],
      ]),
    ],
  };
}
