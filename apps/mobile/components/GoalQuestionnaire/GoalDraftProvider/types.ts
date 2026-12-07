import type { GoalAnswers, GoalDraftAnswers } from "@keylow/core/training";
import type { ReactNode } from "react";

export type GoalDraftProviderProps = {
  children: ReactNode;
  /** The current goal's answers, so the flow opens filled. Read once, when the flow opens. */
  initialAnswers?: GoalDraftAnswers | undefined;
  /**
   * Finished answers kept on the phone, which become the draft. Changes are still counted against
   * `initialAnswers`, so the flow knows they are not saved. Read once, when the flow opens.
   */
  keptAnswers?: GoalAnswers | undefined;
  /** The signed in account the answers are kept for while the phone is offline. With none, nothing is kept. */
  accountId?: string | null | undefined;
};
