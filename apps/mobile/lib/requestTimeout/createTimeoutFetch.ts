import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  NETWORK_FAILURE_MESSAGE,
  REQUEST_TIMEOUT_BY_PATH_PREFIX,
} from "./constants";

type FetchFunction = typeof fetch;
type FetchInput = Parameters<FetchFunction>[0];

const PATH_OF_URL = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i;

function pathOf(input: FetchInput): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return PATH_OF_URL.exec(url)?.[1] ?? "";
}

function timeoutFor(input: FetchInput): number {
  const path = pathOf(input);
  return (
    REQUEST_TIMEOUT_BY_PATH_PREFIX.find(({ pathPrefix }) => path.startsWith(pathPrefix))
      ?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  );
}

/**
 * Wraps a `fetch` so a request that gets no answer ends. It takes the place of `AbortSignal.timeout` and
 * `AbortSignal.any`, which React Native's `AbortSignal` does not have.
 *
 * A request that times out fails with the `TypeError` React Native's own fetch gives for a dropped
 * connection, with a fixed message, so supabase-js, the repositories and the screens treat it as one. It
 * is not an `AbortError`: auth-js and postgrest-js would handle that alike, but a caller that aborts on
 * purpose and a request that timed out must stay apart. The caller's own signal still aborts the request,
 * and its error is passed on as it came.
 *
 * The bound covers the wait for the response to start. A body that stalls after that is not covered.
 */
export function createTimeoutFetch(baseFetch: FetchFunction): FetchFunction {
  return async (input, init) => {
    const callerSignal = init?.signal;
    const controller = new AbortController();

    const abortFromCaller = () => {
      controller.abort();
    };
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutFor(input));

    if (callerSignal?.aborted) {
      abortFromCaller();
    }
    callerSignal?.addEventListener("abort", abortFromCaller);

    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      // Only this wrapper's timer and the caller's signal abort the controller, so an abort the caller
      // did not make is the timeout.
      if (controller.signal.aborted && callerSignal?.aborted !== true) {
        throw new TypeError(NETWORK_FAILURE_MESSAGE);
      }
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", abortFromCaller);
    }
  };
}
