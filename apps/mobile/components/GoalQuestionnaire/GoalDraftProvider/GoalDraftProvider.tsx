import {
  goalAnswersSchema,
  goalDraftReducer,
  hasGoalDraftChanged,
  initialGoalDraft,
} from "@keylow/core/training";
import { useCallback, useEffect, useMemo, useReducer, useState } from "react";

import { useIsOnline } from "../../../lib/connectivity/useIsOnline";
import { keepGoalAnswers, removeKeptGoalAnswers } from "../../../lib/goalDraftKept";
import { GoalDraftContext } from "../goalDraftContext";

import type { GoalDraftProviderProps } from "./types";
import type { GoalDraftContextValue } from "../goalDraftContext";

/**
 * The answers of one goal questionnaire, shared by every question of the flow's stack. They live as long as
 * the flow, so closing it drops them. The summary saves them at the end. It also says whether they differ from
 * those the flow opened with, and can be told to start over from the stored goal once that changes.
 *
 * While the phone is offline, a finished draft that differs from the opened one is kept on the phone,
 * encrypted and under the account, so killing Ki-Lo does not lose it. The kept copy is removed when the flow
 * unmounts. Nothing here is logged.
 */
export function GoalDraftProvider({
  children,
  initialAnswers,
  keptAnswers,
  accountId,
}: GoalDraftProviderProps) {
  const [openedDraft, setOpenedDraft] = useState(() => initialGoalDraft(initialAnswers));
  const [draft, dispatch] = useReducer(goalDraftReducer, keptAnswers ?? openedDraft, (start) =>
    initialGoalDraft(start),
  );
  const [openedWithKeptAnswers] = useState(keptAnswers !== undefined);
  const isOnline = useIsOnline();
  const hasChanges = hasGoalDraftChanged(draft, openedDraft);

  // Offline only, so online use pays no keychain call per change. A draft that is not keepable (it has no
  // changes or it is not finished) takes out what was kept before, or a kill would reopen the flow at answers
  // the person has since taken back.
  useEffect(() => {
    if (accountId === null || accountId === undefined || isOnline) {
      return;
    }
    const finishedAnswers = hasChanges ? goalAnswersSchema.safeParse(draft) : undefined;
    if (finishedAnswers?.success === true) {
      void keepGoalAnswers(accountId, finishedAnswers.data);
    } else {
      void removeKeptGoalAnswers(accountId);
    }
  }, [accountId, isOnline, hasChanges, draft]);

  useEffect(() => {
    if (accountId === null || accountId === undefined) {
      return;
    }
    return () => {
      void removeKeptGoalAnswers(accountId);
    };
  }, [accountId]);

  const answer: GoalDraftContextValue["answer"] = useCallback((answers) => {
    dispatch({ type: "answered", answers });
  }, []);

  // Every answer of the new draft is given, so none of the old draft's is left behind.
  const restart: GoalDraftContextValue["restart"] = useCallback((answers) => {
    setOpenedDraft(initialGoalDraft(answers));
    dispatch({ type: "answered", answers });
  }, []);

  const value = useMemo(
    () => ({ draft, hasChanges, openedWithKeptAnswers, answer, restart }),
    [draft, hasChanges, openedWithKeptAnswers, answer, restart],
  );

  return <GoalDraftContext.Provider value={value}>{children}</GoalDraftContext.Provider>;
}
