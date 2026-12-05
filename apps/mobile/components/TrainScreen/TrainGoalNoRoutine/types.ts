/**
 * What the card shows. `building` is the busy button, `offline` the dimmed one with its line, and
 * `cannot_build` the card that says the answers cannot make a week.
 */
export type TrainBuildState = "ready" | "building" | "offline" | "cannot_build";

export type TrainGoalNoRoutineProps = {
  state: TrainBuildState;
  /** The stored goal's days a week, for the card's sentence. */
  days: number;
  /** The stored goal's minutes a session, for the card's sentence. */
  minutes: number;
  /** Builds the week from the stored goal: "Build my routine". Drawn only when it is given. */
  onBuild?: (() => void) | undefined;
  /** Opens the questions at "What can you use?": "Change my answers", on the cannot build card. Drawn only when it is given. */
  onChangeAnswers?: (() => void) | undefined;
  onCreateRoutine?: (() => void) | undefined;
  onLogSession?: (() => void) | undefined;
  /** Dims "Log a session" and stops it responding, since starting a session needs a connection. */
  isLogDisabled: boolean;
  /** Shows a spinner on "Log a session" and stops it responding, while the session is being started. */
  isStarting?: boolean | undefined;
};
