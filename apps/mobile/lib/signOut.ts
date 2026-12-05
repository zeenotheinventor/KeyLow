import { endSession } from "./endSession";
import { removeKeptGoalAnswers } from "./goalDraftKept";
import { readStoredUserId, removeStoredSession, supabase } from "./supabase";
import { clearWidgets } from "./widgets/clearWidgets";

/** How long a sign out waits for the kept goal answers to be removed before it goes on without them. */
export const KEPT_ANSWERS_REMOVAL_TIMEOUT_IN_MILLISECONDS = 2000;

/** Resolves when the removal does, or when the time is up, whichever comes first. */
async function removeWithinTime(accountId: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, KEPT_ANSWERS_REMOVAL_TIMEOUT_IN_MILLISECONDS);
  });

  try {
    await Promise.race([removeKeptGoalAnswers(accountId), timeUp]);
  } finally {
    clearTimeout(timer);
  }
}

/** Signs the person out of the app. Every sign out button calls this and not `supabase.auth.signOut`. */
export async function signOut(): Promise<void> {
  // The goal answers kept on the phone go with the session. The account is read from the stored session,
  // which is still there. A keychain that is slow or fails must not keep the person signed in, so the removal
  // is given a short time and the sign out goes on without it.
  try {
    const accountId = await readStoredUserId();
    if (accountId !== null) {
      await removeWithinTime(accountId);
    }
  } catch {
    // Nothing to do: the sign out is the part that matters.
  }

  return endSession(supabase.auth, removeStoredSession, clearWidgets);
}
