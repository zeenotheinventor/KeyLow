/**
 * What the footer offers when nothing is running and nothing has failed: `save_and_build` for answers that
 * differ from the stored goal when no routine is active, `build` for the stored goal when none is, `save` for
 * changed answers when a routine is active or cannot be told, and `none` for the stored goal then.
 */
export type GoalSummaryFooterOffer = "save_and_build" | "build" | "save" | "none";

/** `working` is a save or a build that has not settled, and `built` is a routine that landed while its screen opens. */
export type GoalSummaryFooterStage = "idle" | "working" | "built";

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
  onBuild: () => void;
  onSave: () => void;
  onTryAgain: () => void;
  onNotNow: () => void;
  onChangeAnswers: () => void;
  onCreateOwnRoutine: () => void;
};
