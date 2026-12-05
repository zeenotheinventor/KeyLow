/**
 * What the footer offers when nothing is running and nothing has failed: `save_and_build` for answers that
 * differ from the stored goal when no routine is active, `build` for the stored goal when none is, `save` for
 * changed answers when a routine is active or cannot be told, `keep_or_build` for the stored goal when a
 * routine is active (Done, and Build a routine from this goal), and `none` for the stored goal when the
 * routine cannot be told.
 */
export type GoalSummaryFooterOffer = "save_and_build" | "build" | "save" | "keep_or_build" | "none";

/**
 * `working` is a save or a build that has not settled, `built` is a routine that landed while its screen
 * opens, and `saved` is a goal that was saved while Goal saved opens.
 */
export type GoalSummaryFooterStage = "idle" | "working" | "built" | "saved";

export type GoalSummaryFooterProps = {
  offer: GoalSummaryFooterOffer;
  stage: GoalSummaryFooterStage;
  /** What the last build said when it did not land: a failure, or a refusal of the week. Null before one. */
  failure: "failed" | "cannot_build" | null;
  /** Whether the phone is offline, which dims the build buttons. */
  isOffline: boolean;
  /** Whether Save goal is saving, for the shipped footer. */
  isSavingGoal: boolean;
  onSaveAndBuild: () => void;
  /** Build my routine, or Build a routine from this goal when a routine is active. */
  onBuild: () => void;
  onDone: () => void;
  onSave: () => void;
  onTryAgain: () => void;
  onNotNow: () => void;
  onChangeAnswers: () => void;
  onCreateOwnRoutine: () => void;
};
