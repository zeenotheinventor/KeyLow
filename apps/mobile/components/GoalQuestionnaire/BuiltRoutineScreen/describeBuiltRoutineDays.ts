import {
  describeBuiltDayName,
  describeBuiltDaySummary,
  describePlannedExerciseTarget,
} from "@keylow/core/copy";
import {
  draftOfStoredRoutine,
  summariseBuiltRoutine,
  WEEK_BUILD_PARAMS_V2,
} from "@keylow/core/training";

import type { AssistantActionCardDay } from "../../ui";
import type { RoutineDetail } from "@keylow/api-client";

/**
 * The days of a stored routine as the card draws them. The counts and the minutes come from core's
 * `summariseBuiltRoutine`, with the session time the build was made with, so nothing is added up here, and
 * every name and word is the stored routine's or core's.
 */
export function describeBuiltRoutineDays(routine: RoutineDetail): AssistantActionCardDay[] {
  const summary = summariseBuiltRoutine(
    draftOfStoredRoutine(routine),
    WEEK_BUILD_PARAMS_V2.suggest.sessionTime,
  );

  return summary.days.flatMap((daySummary, index) => {
    const day = routine.days[index];
    if (day === undefined) {
      return [];
    }

    return [
      {
        name: describeBuiltDayName(day.name, day.weekday),
        summary: describeBuiltDaySummary(
          daySummary.exerciseCount,
          daySummary.setCount,
          daySummary.minutes,
        ),
        exercises: day.exercises.map((exercise) => ({
          name: exercise.exercise.name,
          detail: describePlannedExerciseTarget({
            sets: exercise.target_sets,
            repMin: exercise.rep_min,
            repMax: exercise.rep_max,
            rir: exercise.target_rir,
          }),
        })),
      },
    ];
  });
}
