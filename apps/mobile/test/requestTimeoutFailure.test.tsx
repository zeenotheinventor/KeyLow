import {
  getMyTermsAcceptance,
  acceptTerms,
  invokeEdgeFunction,
  KeyLowProvider,
  toEdgeErrorKind,
  useAcceptTerms,
  useTermsAcceptance,
} from "@keylow/api-client";
import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { createTimeoutFetch } from "../lib/requestTimeout";
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  FUNCTIONS_REQUEST_TIMEOUT_MS,
  SIGN_OUT_REQUEST_TIMEOUT_MS,
  TIMEOUT_ERROR_MESSAGE,
} from "../lib/requestTimeout/constants";

import type { Database } from "@keylow/api-client";
import type { ReactNode } from "react";

const API_URL = "http://192.168.1.10:54321";
const STORAGE_KEY = "sb-test-auth-token";

type FetchArguments = Parameters<typeof fetch>;
type BaseFetch = (...fetchArguments: FetchArguments) => Promise<Response>;

/** The route is cut and nothing answers: the request stays open until it is aborted. */
const silentFetch: BaseFetch = (_input, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/**
 * A dropped connection under the `fetch` of `expo/fetch`, which the app runs (expo's `FetchError`: an
 * `Error` whose message starts with "fetch failed:", and whose name is the default one).
 */
const droppedFetch: BaseFetch = () =>
  Promise.reject(new Error("fetch failed: The network connection was lost."));

function countingFetch(baseFetch: BaseFetch) {
  const calls: string[] = [];
  const counted: BaseFetch = (input, init) => {
    calls.push(`${init?.method ?? "GET"} ${typeof input === "string" ? input : "?"}`);
    return baseFetch(input, init);
  };
  return { calls, counted };
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

function createTestClient(baseFetch: BaseFetch, storage = createMemoryStorage()) {
  return createClient<Database>(API_URL, "publishable-key", {
    auth: {
      storage,
      storageKey: STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch: createTimeoutFetch(baseFetch) },
  });
}

function storedSession(expiresInSeconds: number) {
  return JSON.stringify({
    access_token: "access-token",
    refresh_token: "refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
    user: { id: "user-id", aud: "authenticated" },
  });
}

async function errorOf(attempt: Promise<unknown>): Promise<Error> {
  try {
    await attempt;
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
  }
  throw new Error("The call was expected to fail");
}

function renderWithClient<Result>(
  baseFetch: BaseFetch,
  useHook: () => Result,
  retryReads: number | false = false,
) {
  const client = createTestClient(baseFetch);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: retryReads }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <KeyLowProvider client={client} queryClient={queryClient}>
      {children}
    </KeyLowProvider>
  );
  return renderHook(useHook, { wrapper });
}

async function renderAcceptTerms(baseFetch: BaseFetch) {
  const { result } = await renderWithClient(baseFetch, () => useAcceptTerms());
  await act(async () => {
    result.current.mutate("2026-12");
    await Promise.resolve();
  });
  return result;
}

describe("a request that gets no answer, seen from supabase-js, a repository, a hook and auth", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("a read", () => {
    it("should make one request and fail at the bound, because postgrest-js does not retry an abort", async () => {
      const { calls, counted } = countingFetch(silentFetch);
      const client = createTestClient(counted);
      const outcome = errorOf(getMyTermsAcceptance(client));

      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS - 1);
      expect(calls).toHaveLength(1);

      await jest.advanceTimersByTimeAsync(1);
      const error = await outcome;

      expect(calls).toHaveLength(1);
      expect(error.message).toBe(
        `Could not load your terms acceptance (AbortError: ${TIMEOUT_ERROR_MESSAGE})`,
      );
      expect(error.cause).toEqual({ code: "" });
    });

    it("should still retry a read that fails at once, three times with 1, 2 and 4 seconds between", async () => {
      const { calls, counted } = countingFetch(droppedFetch);
      const client = createTestClient(counted);
      const outcome = errorOf(getMyTermsAcceptance(client));

      await jest.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(1_000);
      expect(calls).toHaveLength(2);
      await jest.advanceTimersByTimeAsync(2_000);
      expect(calls).toHaveLength(3);
      await jest.advanceTimersByTimeAsync(4_000);
      expect(calls).toHaveLength(4);

      expect((await outcome).cause).toEqual({ code: "" });
    });
  });

  describe("a write", () => {
    it("should make one request and fail at the bound", async () => {
      const { calls, counted } = countingFetch(silentFetch);
      const outcome = errorOf(acceptTerms(createTestClient(counted), "2026-12"));

      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS - 1);
      expect(calls).toHaveLength(1);

      await jest.advanceTimersByTimeAsync(1);

      expect((await outcome).message).toBe(
        `Could not accept the terms (AbortError: ${TIMEOUT_ERROR_MESSAGE})`,
      );
      expect(calls).toHaveLength(1);
    });
  });

  describe("told apart from a dropped connection", () => {
    it("should give a repository the same cause code, so no branch differs", async () => {
      const dropped = errorOf(acceptTerms(createTestClient(droppedFetch), "2026-12"));
      const silent = errorOf(acceptTerms(createTestClient(silentFetch), "2026-12"));
      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);

      expect((await silent).cause).toEqual((await dropped).cause);
    });

    it("should leave a mutation in the same failed state as a dropped connection does", async () => {
      const dropped = await renderAcceptTerms(droppedFetch);
      const silent = await renderAcceptTerms(silentFetch);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
      });

      await waitFor(() => {
        expect(silent.current.isError).toBe(true);
      });
      expect(dropped.current.isError).toBe(true);
      expect(silent.current.status).toBe(dropped.current.status);
      expect(silent.current.error?.cause).toEqual(dropped.current.error?.cause);
    });

    it("should keep a mutation pending until the bound has passed", async () => {
      const silent = await renderAcceptTerms(silentFetch);

      await act(async () => {
        await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS - 1);
      });

      expect(silent.current.isPending).toBe(true);
    });

    it("should end a query in the error state and not in a silent cancel", async () => {
      const { result } = await renderWithClient(silentFetch, () => useTermsAcceptance());

      await act(async () => {
        await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
      });

      await waitFor(() => {
        expect(result.current.status).toBe("error");
      });
      expect(result.current.fetchStatus).toBe("idle");
      expect(result.current.error?.cause).toEqual({ code: "" });
    });

    it("should end a query that a dropped connection failed in the same state", async () => {
      const { result } = await renderWithClient(droppedFetch, () => useTermsAcceptance());

      await act(async () => {
        await jest.advanceTimersByTimeAsync(7_000);
      });

      await waitFor(() => {
        expect(result.current.status).toBe("error");
      });
      expect(result.current.fetchStatus).toBe("idle");
    });
  });

  describe("an Edge Function call", () => {
    it("should fail at its own bound as a failed call, with the timeout as the cause", async () => {
      const settled = jest.fn();
      const outcome = errorOf(invokeEdgeFunction(createTestClient(silentFetch), "run-checkin"));
      void outcome.then(settled);

      await jest.advanceTimersByTimeAsync(FUNCTIONS_REQUEST_TIMEOUT_MS - 1);
      expect(settled).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      const error = await outcome;

      expect(error.message).toBe('Edge function "run-checkin" failed');
      expect(toEdgeErrorKind(error)).toBe("failed");
      expect(error.cause).toHaveProperty("name", "FunctionsFetchError");
      expect(error.cause).toHaveProperty(
        "context",
        expect.objectContaining({ name: "AbortError", message: TIMEOUT_ERROR_MESSAGE }),
      );
    });

    it("should read as failed for a dropped connection too", async () => {
      const error = await errorOf(
        invokeEdgeFunction(createTestClient(droppedFetch), "run-checkin"),
      );

      expect(toEdgeErrorKind(error)).toBe("failed");
    });
  });

  describe("auth", () => {
    it("should fail a token refresh once, as a retryable network failure, and keep the session", async () => {
      const expired = storedSession(-60);
      const storage = createMemoryStorage({ [STORAGE_KEY]: expired });
      const { calls, counted } = countingFetch(silentFetch);
      const client = createTestClient(counted, storage);

      const outcome = client.auth.getSession();
      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
      const { error } = await outcome;
      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);

      expect(isAuthRetryableFetchError(error)).toBe(true);
      expect(error).toHaveProperty("status", 0);
      expect(error?.message).toBe(TIMEOUT_ERROR_MESSAGE);
      expect(calls).toHaveLength(1);
      expect(storage.items.get(STORAGE_KEY)).toBe(expired);
    });

    it("should end a sign out at its own shorter bound", async () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: storedSession(3600) });
      const { calls, counted } = countingFetch(silentFetch);
      const client = createTestClient(counted, storage);

      const outcome = client.auth.signOut({ scope: "local" });
      await jest.advanceTimersByTimeAsync(SIGN_OUT_REQUEST_TIMEOUT_MS);
      const { error } = await outcome;

      expect(calls).toEqual([
        expect.stringContaining("POST http://192.168.1.10:54321/auth/v1/logout"),
      ]);
      expect(isAuthRetryableFetchError(error)).toBe(true);
      expect(error).toHaveProperty("status", 0);
    });
  });
});
