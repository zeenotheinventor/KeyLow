import { onlineManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";

import { useSupabase } from "../KeyLowProvider";
import { keys } from "../queryKeys";
import { readPhoto } from "../repos/photoLog";

import type { Database } from "../database.types";
import type { PhotoClientOutcome } from "@keylow/core";
import type { SupabaseClient } from "@supabase/supabase-js";

const OFFLINE: PhotoClientOutcome = { kind: "offline" };
const TIMED_OUT: PhotoClientOutcome = { kind: "timed_out" };
const CANCELLED: PhotoClientOutcome = { kind: "cancelled" };
const FAILED: PhotoClientOutcome = { kind: "failed" };

/** One outcome for one photo. Never rejects. A request that got no answer is offline or timed out, by whether the device is online afterwards. */
async function readOutcome(
  client: SupabaseClient<Database>,
  base64: string,
  signal: AbortSignal | undefined,
): Promise<PhotoClientOutcome> {
  try {
    const outcome = await readPhoto(client, base64, signal);
    if (outcome.kind !== "unreachable") {
      return outcome;
    }
    return onlineManager.isOnline() ? TIMED_OUT : OFFLINE;
  } catch {
    return signal?.aborted === true ? CANCELLED : FAILED;
  }
}

/** Resolves to `cancelled` when the signal aborts, and never otherwise. */
function cancelledWhenAborted(signal: AbortSignal): Promise<PhotoClientOutcome> {
  return new Promise((resolve) => {
    signal.addEventListener(
      "abort",
      () => {
        resolve(CANCELLED);
      },
      { once: true },
    );
  });
}

export type PhotoReadOptions = {
  /** Aborting it stops the request, resolves that `read` to `cancelled` and frees the hook for a retake. */
  signal?: AbortSignal | undefined;
};

/**
 * Reads one photo of a meal through the `assistant` function's photo route. `read(base64, { signal })`
 * resolves to one typed outcome and never rejects: the server's own result as it came, or the app's
 * `offline` (no connection, with no request), `too_large` (over `PHOTO_MAX_BYTES` once decoded, with no
 * request), `timed_out` (the request got no answer and the device is still online), `failed` (an answer
 * that is not a result of the contract) or `cancelled`. The screen chooses the words.
 *
 * One photo is one turn. A `read` while another is pending gets the pending promise and starts no request,
 * whatever photo it is given, and ignores its own `signal`: a screen uses one hook instance and one
 * `AbortController` per photo. A signal that is already aborted always gives `cancelled`, before any other
 * check. Aborting the `signal` of the pending read stops its request, resolves it to
 * `cancelled` at once (even if the request ignores the signal) and frees the hook, so a retake sends a new request and can never be given the
 * cancelled photo's answer. A `consent_needed` notice marks the assistant status stale, so the consent
 * screen reads the current state.
 *
 * This is not a mutation on purpose: a mutation keeps its variables, the photo, in the mutation cache after
 * it settles. Nothing is cached, persisted, logged or put in an error: the photo and what the server read of it
 * live in the caller's memory only.
 */
export function usePhotoRead() {
  const client = useSupabase();
  const queryClient = useQueryClient();
  const pending = useRef<Promise<PhotoClientOutcome> | null>(null);
  const [isReading, setIsReading] = useState(false);

  const read = useCallback(
    (base64: string, options: PhotoReadOptions = {}): Promise<PhotoClientOutcome> => {
      if (pending.current !== null) {
        return pending.current;
      }
      const { signal } = options;
      if (signal?.aborted === true) {
        return Promise.resolve(CANCELLED);
      }
      if (!onlineManager.isOnline()) {
        return Promise.resolve(OFFLINE);
      }

      const release = () => {
        if (pending.current === flight) {
          pending.current = null;
          setIsReading(false);
        }
      };
      const answer = readOutcome(client, base64, signal);
      // The abort answers for the read whatever the request does, so a fetch that ignores the signal cannot hold it.
      const flight: Promise<PhotoClientOutcome> = (
        signal === undefined ? answer : Promise.race([answer, cancelledWhenAborted(signal)])
      )
        .then((outcome) => {
          if (outcome.kind === "notice" && outcome.notice.code === "consent_needed") {
            void queryClient.invalidateQueries({ queryKey: keys.assistant.status });
          }
          return outcome;
        })
        .finally(() => {
          signal?.removeEventListener("abort", release);
          release();
        });

      pending.current = flight;
      setIsReading(true);
      signal?.addEventListener("abort", release, { once: true });
      return flight;
    },
    [client, queryClient],
  );

  return { read, isReading };
}
