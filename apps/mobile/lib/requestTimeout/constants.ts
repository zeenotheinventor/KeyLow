/** How long a database or auth request waits for any answer before it fails as a dropped connection does. */
export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;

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
  { pathPrefix: "/functions/v1/", timeoutMs: FUNCTIONS_REQUEST_TIMEOUT_MS },
  { pathPrefix: "/storage/v1/", timeoutMs: STORAGE_REQUEST_TIMEOUT_MS },
];

/** The message React Native's own fetch fails with when it cannot reach the server. A timeout ends with it. */
export const NETWORK_FAILURE_MESSAGE = "Network request failed";
