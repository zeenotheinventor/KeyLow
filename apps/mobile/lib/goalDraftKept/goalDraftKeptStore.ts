import { goalAnswersSchema } from "@keylow/core/training";
import * as SecureStore from "expo-secure-store";

import { LargeSecureStore } from "../LargeSecureStore";

import type { GoalAnswers } from "@keylow/core/training";

/** Where one account's finished goal answers are kept, so another account on the phone never reads them. */
export const goalDraftStorageKey = (accountId: string): string => `goalDraft.kept.${accountId}`;

// Encrypted as the diary cache is, with the key kept to this device. Made on first use, so importing this
// module touches no native storage.
let storage: LargeSecureStore | undefined;
const keptStorage = (): LargeSecureStore => {
  storage ??= new LargeSecureStore({
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return storage;
};

// One step at a time, in the order they were asked for, so a removal that follows a write that is still
// running cannot be undone by it, and two reads that start together cannot both be given the answers.
let steps: Promise<unknown> = Promise.resolve();
function inOrder<Result>(step: () => Promise<Result>): Promise<Result> {
  const result = steps.then(step, step);
  steps = result.catch(() => undefined);
  return result;
}

/**
 * Keeps the answers, replacing any kept before. A store that cannot be written is not raised and not logged:
 * the answers are health data, and the person loses only what they would have lost without this.
 */
export function keepGoalAnswers(accountId: string, answers: GoalAnswers): Promise<void> {
  return inOrder(async () => {
    try {
      await keptStorage().setItem(goalDraftStorageKey(accountId), JSON.stringify(answers));
    } catch {
      // Nothing to do, and nothing to say: any message could carry an answer.
    }
  });
}

/** Removes the answers kept for the account. A store that cannot be emptied is not raised. */
export function removeKeptGoalAnswers(accountId: string): Promise<void> {
  return inOrder(async () => {
    try {
      await keptStorage().removeItem(goalDraftStorageKey(accountId));
    } catch {
      // Nothing to do: the next removal tries again.
    }
  });
}

/**
 * The answers kept for the account, which are removed as they are read. A store that cannot be read, or
 * that holds anything which is not a set of goal answers, counts as nothing kept, and what it holds is
 * removed. Nothing is raised or logged.
 */
export function takeKeptGoalAnswers(accountId: string): Promise<GoalAnswers | undefined> {
  return inOrder(async () => {
    const key = goalDraftStorageKey(accountId);
    try {
      const stored = await keptStorage().getItem(key);
      if (stored === null) {
        return undefined;
      }
      await keptStorage().removeItem(key);
      return parseKeptAnswers(stored);
    } catch {
      // Not readable counts as nothing kept, and what is there is removed too.
      await keptStorage()
        .removeItem(key)
        .catch(() => undefined);
      return undefined;
    }
  });
}

function parseKeptAnswers(stored: string): GoalAnswers | undefined {
  try {
    const result = goalAnswersSchema.safeParse(JSON.parse(stored));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}
