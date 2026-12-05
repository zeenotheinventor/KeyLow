/**
 * How long a database or auth request waits for any answer before it fails. Auth-js makes no second attempt
 * at a token refresh only because one attempt uses up its whole 30 second tick (`AUTO_REFRESH_TICK_DURATION_MS`),
 * so lowering this bound would let a stuck refresh be tried again.
 */
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

/** Sign out falls back to removing the session on the phone, so it should not make the person wait the full bound. */
export const SIGN_OUT_REQUEST_TIMEOUT_MS = 10_000;

/** Edge Functions may do real work (a check-in, an account deletion, a lookup at a food database). */
export const FUNCTIONS_REQUEST_TIMEOUT_MS = 60_000;

/** A file upload or download on a slow mobile connection is long on purpose. */
export const STORAGE_REQUEST_TIMEOUT_MS = 120_000;

/**
 * The bound for each kind of request, by the start of its path. The first match wins and anything that
 * matches none gets `DEFAULT_REQUEST_TIMEOUT_MS`. This is the one place a request is made longer.
 */
export const REQUEST_TIMEOUT_BY_PATH_PREFIX: readonly {
  pathPrefix: string;
  timeoutMs: number;
}[] = [
  { pathPrefix: "/auth/v1/logout", timeoutMs: SIGN_OUT_REQUEST_TIMEOUT_MS },
  { pathPrefix: "/functions/v1/", timeoutMs: FUNCTIONS_REQUEST_TIMEOUT_MS },
  { pathPrefix: "/storage/v1/", timeoutMs: STORAGE_REQUEST_TIMEOUT_MS },
];

/**
 * The message of the error a timed out request fails with. It names no URL, query or body, so it is safe in
 * any log line.
 */
export const TIMEOUT_ERROR_MESSAGE = "The request timed out";
