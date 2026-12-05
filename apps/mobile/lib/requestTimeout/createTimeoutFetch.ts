import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  TIMEOUT_ERROR_MESSAGE,
  REQUEST_TIMEOUT_BY_PATH_PREFIX,
} from "./constants";

type FetchFunction = typeof fetch;
type FetchInput = Parameters<FetchFunction>[0];

const PATH_OF_URL = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i;

function pathOf(input: FetchInput): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return PATH_OF_URL.exec(url)?.[1] ?? "";
}

/** The signal a `Request` brings with it. A string or a URL has none. */
function signalOf(input: FetchInput): AbortSignal | undefined {
  return typeof input === "string" || input instanceof URL ? undefined : input.signal;
}

function timeoutFor(input: FetchInput): number {
  const path = pathOf(input);
  return (
    REQUEST_TIMEOUT_BY_PATH_PREFIX.find(({ pathPrefix }) => path.startsWith(pathPrefix))
      ?.timeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
  );
}

/**
 * Wraps a `fetch` so a request that gets no answer ends. It does the work of `AbortSignal.timeout` and
 * `AbortSignal.any` with an `AbortController` and a timer, which works under Jest and on both runtimes.
 *
 * A request that times out fails with an error named `AbortError` and a fixed message. The name matters:
 * postgrest-js retries a failed read three times unless the error is named `AbortError`, and a silent read
 * retried that way would wait about four times the bound. Auth-js turns any fetch failure into a retryable
 * error with status 0, and functions-js into a fetch error, so those layers read it as they read a drop.
 * What no screen, hook or repository can do is tell it from a dropped connection: they all fail with the
 * same cause code and the same kind. A drop under `expo/fetch`, the fetch the app runs, is a `FetchError`
 * whose message starts with "fetch failed".
 *
 * The caller's own signal still aborts the request, and its error is passed on as it came, so a request
 * the caller cancelled is not taken for a timeout.
 *
 * The bound covers the wait for the response to start. A body that stalls after that is not covered.
 */
export function createTimeoutFetch(baseFetch: FetchFunction): FetchFunction {
  return async (input, init) => {
    const callerSignal = init?.signal ?? signalOf(input);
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
        const timeoutError = new Error(TIMEOUT_ERROR_MESSAGE);
        timeoutError.name = "AbortError";
        throw timeoutError;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener("abort", abortFromCaller);
    }
  };
}
