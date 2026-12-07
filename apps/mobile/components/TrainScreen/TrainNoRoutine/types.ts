export type TrainNoRoutineProps = {
  onCreateRoutine?: (() => void) | undefined;
  onLogSession?: (() => void) | undefined;
  /** Dims "Log a session anyway" and stops it responding, since starting a session needs a connection. */
  isLogDisabled: boolean;
  /** Shows a spinner on "Log a session" and stops it responding, while the session is being started. */
  isStarting?: boolean | undefined;
  /**
   * Builds the week from the stored goal: "Build my routine", the main button, above the other two, with the
   * three one to a line. Given only when a goal is stored, and without it the card is as it ships.
   */
  onBuild?: (() => void) | undefined;
  /** Whether the build is under way (busy, the other two dimmed), or cannot start offline (dimmed, with a line under it). Defaults to `ready`. */
  buildState?: "ready" | "building" | "offline" | undefined;
};
