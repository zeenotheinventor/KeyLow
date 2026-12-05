import { endSession } from "./endSession";
import { removeKeptGoalAnswers } from "./goalDraftKept";
import { readStoredUserId, removeStoredSession, supabase } from "./supabase";
import { clearWidgets } from "./widgets/clearWidgets";

/** Signs the person out of the app. Every sign out button calls this and not `supabase.auth.signOut`. */
export async function signOut(): Promise<void> {
  // The goal answers kept on the phone go with the session. The account is read from the stored session,
  // which is still there, and a failure here must not keep the person signed in.
  try {
    const accountId = await readStoredUserId();
    if (accountId !== null) {
      await removeKeptGoalAnswers(accountId);
    }
  } catch {
    // Nothing to do: the sign out is the part that matters.
  }

  return endSession(supabase.auth, removeStoredSession, clearWidgets);
}
