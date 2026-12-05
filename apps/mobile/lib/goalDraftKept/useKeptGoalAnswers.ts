import { useEffect, useRef, useState } from "react";

import { takeKeptGoalAnswers } from "./goalDraftKeptStore";
import { withinKeptAnswersTimeout } from "./withinKeptAnswersTimeout";
import { readStoredUserId } from "../supabase";

import type { GoalAnswers } from "@keylow/core/training";

type KeptGoalAnswersRead =
  | { status: "reading" }
  | {
      status: "read";
      /** Who is signed in, or null when no one is or the stored session cannot be read. */
      accountId: string | null;
      /** What was kept for that account, already removed from the phone. */
      answers: GoalAnswers | undefined;
    };

const nothingKept: KeptGoalAnswersRead = { status: "read", accountId: null, answers: undefined };

async function readKeptGoalAnswers(): Promise<KeptGoalAnswersRead> {
  const accountId = await readStoredUserId().catch(() => null);

  return {
    status: "read",
    accountId,
    answers: accountId === null ? undefined : await takeKeptGoalAnswers(accountId),
  };
}

/**
 * Reads the answers kept on the phone for the signed in account, once, when the goal flow opens. The read
 * removes them, so it is started once however many times the effect runs, and the answers are not lost to a
 * second run that finds nothing.
 */
export function useKeptGoalAnswers(): KeptGoalAnswersRead {
  const [read, setRead] = useState<KeptGoalAnswersRead>({ status: "reading" });
  const pendingRead = useRef<Promise<KeptGoalAnswersRead> | undefined>(undefined);

  useEffect(() => {
    let isCancelled = false;
    // A keychain that never answers must not leave the flow on its skeleton, so the flow opens as it does
    // today, with nothing kept, once the read has had its time.
    pendingRead.current ??= withinKeptAnswersTimeout(readKeptGoalAnswers(), nothingKept);
    void pendingRead.current.then((result) => {
      if (!isCancelled) {
        setRead(result);
      }
    });

    return () => {
      isCancelled = true;
    };
  }, []);

  return read;
}
