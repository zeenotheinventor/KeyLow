import type { RoutineDetail } from "@keylow/api-client";

export type BuiltRoutineScreenProps = {
  /** The routine the flow built, which is saved and active when the screen opens. */
  routine: RoutineDetail;
};

/**
 * What the screen says about the build. `built` offers Undo. `undone` is the card left muted after it.
 * `unavailable` is a routine that changed, or a workout that started, or an earlier routine that is gone, so
 * Undo is no longer offered. `other_active` is another routine made active since.
 */
export type BuiltRoutineView = "built" | "undone" | "unavailable" | "other_active";
