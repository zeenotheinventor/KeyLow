import { useSupabase } from "@keylow/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useEffect, useRef, useState } from "react";

import {
  DIARY_CACHE_BUSTER,
  DIARY_CACHE_MAX_AGE_MS,
  createDiaryCachePersister,
  createShouldDehydrateQuery,
} from "../../lib/diaryCache";
import { createDiaryCacheStorage } from "../../lib/diaryCache/createDiaryCacheStorage";
import { removeAllKeptGoalAnswers } from "../../lib/goalDraftKept";

import type { PersistedDiaryCacheProps } from "./types";

/**
 * Keeps the diary and training reads on the phone, so the diary opens at once and without a connection,
 * and so do the body's heat, the active routine and the week's sessions. The stored cache is read
 * before any query runs, and the queries it holds show their data while they refresh. Only the
 * families `isPersistedQuery` lists are stored (of the sets reads only the newest), no write is, and
 * web does not use this. It sits inside `KeyLowProvider`, whose query client it persists, and outside
 * the sign-in gate, so the gate's own read finds the stored acceptance.
 *
 * The stored cache is encrypted (see `createDiaryCacheStorage`), so a backup of the phone holds none of
 * it in the clear. On a sign out, which is also how an account deletion ends, the stored cache and
 * its key are removed and the one in memory is reset, so the next person to sign in never sees it. Supabase reporting no session at a
 * start does not clear it: offline, with an access token that has expired, it reports no session
 * although the person is still signed in, and that is when the cache is wanted.
 */
export function PersistedDiaryCache({ children, readStoredUserId }: PersistedDiaryCacheProps) {
  const client = useSupabase();
  const queryClient = useQueryClient();
  const [persister] = useState(() =>
    createDiaryCachePersister(createDiaryCacheStorage(), readStoredUserId),
  );
  const hasSeenSignOut = useRef(false);

  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        hasSeenSignOut.current = true;
        void persister.removeClient();
        // The goal answers kept on the phone go too, for any account. This is the app wide SIGNED_OUT
        // listener, mounted whether or not the goal flow is open, and a session lost without a sign out
        // leaves no account id to name.
        void removeAllKeptGoalAnswers();
        void queryClient.resetQueries();
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [client, persister, queryClient]);

  return (
    <PersistQueryClientProvider
      client={queryClient}
      // A sign out can come before the stored cache has been read, and the read then fills
      // the cache after the reset. So the reset is made again once the read is done.
      onSuccess={() => {
        if (hasSeenSignOut.current) {
          void queryClient.resetQueries();
        }
      }}
      persistOptions={{
        persister,
        maxAge: DIARY_CACHE_MAX_AGE_MS,
        buster: DIARY_CACHE_BUSTER,
        dehydrateOptions: {
          shouldDehydrateQuery: createShouldDehydrateQuery(queryClient),
          // A write waits for a connection, and is never replayed from storage.
          shouldDehydrateMutation: () => false,
        },
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
