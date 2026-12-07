import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

import { readStoredUser, supabase } from "./supabase";

import type { User } from "@supabase/supabase-js";

/**
 * The signed in account, read from the session the phone already holds and kept in step with it. It is null
 * until the session has been read, and when there is none. A refresh that fails for want of a connection
 * leaves the account stored on the phone. It makes no request of its own.
 */
export function useSessionUser(): User | null {
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let isCancelled = false;
    // An event is newer than a read that was started before it, so once one has named the account the read
    // may not replace it. A read that began before a sign in was stored answers with no session, and without
    // this it would undo the SIGNED_IN that came while it was waiting, and nothing would set the user again.
    let hasHeardAnEvent = false;

    void supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        // An access token about to expire is refreshed as it is read, and with no connection that fails with
        // no session and a network error, although the account is still stored and still signed in (the sign
        // in gate counts it so). That is not "no one", so the stored account stands until a refresh succeeds.
        if (data.session !== null) {
          return data.session.user;
        }
        return isAuthRetryableFetchError(error) ? await readStoredUser().catch(() => null) : null;
      })
      .then((readUser) => {
        if (!isCancelled && !hasHeardAnEvent) {
          setUser(readUser);
        }
      });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // An offline start repeats no session here although one is stored, and the read above is the one that
      // tells the two apart, so this event is not allowed to undo it.
      if (event === "INITIAL_SESSION" && session === null) {
        return;
      }
      hasHeardAnEvent = true;
      setUser(session?.user ?? null);
    });

    return () => {
      isCancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  return user;
}
