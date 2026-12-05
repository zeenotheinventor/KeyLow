import type { SuggestionNotices } from "@keylow/api-client";

/** What a start needs besides the moment: the routine day to follow, or null for a free session, and the profile's zone. */
export type TrainSessionStart = {
  routineDayId: string | null;
  timeZone: string;
};

/** What the build and its Undo tell the person besides the screen's own cards. */
export type TrainRoutineNotices = {
  /**
   * Shows the danger toast of a build or an Undo that did not go through, with Try again: `retry` does the work
   * again. The Build my routine button is drawn only when the screen is given these.
   */
  onFailure: (failure: { message: string; retry: () => void }) => void;
};

export type TrainScreenProps = {
  /** Shows a spinner on the buttons that start a session, and stops them responding, while a start is under way. */
  isStarting?: boolean | undefined;
  /**
   * Starts a session that follows no routine day: "Log a session" on the first visit and on a rest day,
   * "Log a session anyway" with no routine and "Log another session" on the Done card. The screen draws each
   * of those buttons only when it is given.
   */
  onLogSession?: ((start: TrainSessionStart) => void) | undefined;
  /** Opens the routine editor: "Create routine". Drawn only when it is given. */
  onCreateRoutine?: (() => void) | undefined;
  /** Opens the routines list: the "Routines" button in the header, last of the three. Drawn only when it is given. */
  onOpenRoutines?: (() => void) | undefined;
  /**
   * Whether the Train tab is the screen in front. The notice that a routine was built and the cannot build card
   * go when it is not. Defaults to true.
   */
  isFocused?: boolean | undefined;
  /** What a build and its Undo show on a failure. "Build my routine" is drawn only when it is given. */
  routineNotices?: TrainRoutineNotices | undefined;
  /** Opens the questions at "What can you use?", every answer filled: "Change my answers". Drawn only when it is given. */
  onChangeAnswers?: (() => void) | undefined;
  /**
   * Opens the editor on the routine just built, given its id: "Edit routine" on the notice. Drawn only when it is
   * given. It answers whether the editor is being opened, and the notice goes only then, so a press that was
   * dropped can be made again.
   */
  onEditRoutine?: ((routineId: string) => boolean) | undefined;
  /** Opens the goal questionnaire: "Set your goal". Drawn only when it is given. */
  onSetGoal?: (() => void) | undefined;
  /**
   * Starts the day's session: "Start Legs" on the Today card, and the day picked in the Pick day sheet.
   * Both are drawn only when it is given.
   */
  onStart?: ((start: TrainSessionStart) => void) | undefined;
  /** Reopens the session in progress: "Resume Legs" on the Today card. Drawn only when it is given. */
  onResume?: (() => void) | undefined;
  /**
   * Opens a finished session, given its id: "View session" on the Today card (today's session that ended
   * last) and a logged day of the week strip (that day's). Drawn, and pressable, only when it is given.
   */
  onViewSession?: ((sessionId: string) => void) | undefined;
  /** Opens the assistant: the "Assistant" button in the header, first of the three. Drawn only when it is given. */
  onOpenAssistant?: (() => void) | undefined;
  /** Opens the history list: the "History" button in the header. Drawn only when it is given. */
  onOpenHistory?: (() => void) | undefined;
  /** Opens the body map: the chevron button on the body map card. Drawn only when it is given. */
  onOpenBodyMap?: (() => void) | undefined;
  /**
   * What the suggestion card does with the toast: one with Undo for an add, and a failure sentence. The
   * card is drawn only when it is given.
   */
  suggestionNotices?: SuggestionNotices | undefined;
};
