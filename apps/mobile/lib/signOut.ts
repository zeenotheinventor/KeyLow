import { endSession } from "./endSession";
import { removeKeptGoalAnswers, withinKeptAnswersTimeout } from "./goalDraftKept";
import { readStoredUserId, removeStoredSession, supabase } from "./supabase";
import { clearWidgets } from "./widgets/clearWidgets";

/** Signs the person out of the app. Every sign out button calls this and not `supabase.auth.signOut`. */
export async function signOut(): Promise<void> {
  // The goal answers kept on the phone go with the session. The account is read from the stored session,
  // which is still there. A keychain that is slow or fails must not keep the person signed in, so the removal
  // is given a short time and the sign out goes on without it.
  try {
    const accountId = await readStoredUserId();
    if (accountId !== null) {
      await withinKeptAnswersTimeout(removeKeptGoalAnswers(accountId), undefined);
    }
  } catch {
    // Nothing to do: the sign out is the part that matters.
  }

  return endSession(supabase.auth, removeStoredSession, clearWidgets);
}
