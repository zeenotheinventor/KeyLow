import {
  invokeEdgeFunction,
  KeyLowProvider,
  toEdgeErrorKind,
  useAcceptTerms,
} from "@keylow/api-client";
import { createClient, isAuthRetryableFetchError } from "@supabase/supabase-js";
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { createTimeoutFetch } from "../lib/requestTimeout";
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  FUNCTIONS_REQUEST_TIMEOUT_MS,
} from "../lib/requestTimeout/constants";

import type { Database } from "@keylow/api-client";
import type { ReactNode } from "react";

const API_URL = "http://192.168.1.10:54321";
const NETWORK_FAILURE_MESSAGE = "Network request failed";

type FetchArguments = Parameters<typeof fetch>;

/** What React Native's fetch does when the route is cut and nothing answers: nothing, until aborted. */
const silentFetch = (_input: FetchArguments[0], init?: FetchArguments[1]) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => {
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/** What React Native's fetch does when the connection is refused or dropped. */
const droppedFetch = () => Promise.reject(new TypeError(NETWORK_FAILURE_MESSAGE));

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

function createTestClient(baseFetch: typeof fetch, storage = createMemoryStorage()) {
  return createClient<Database>(API_URL, "publishable-key", {
    auth: {
      storage,
      storageKey: "sb-test-auth-token",
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: { fetch: createTimeoutFetch(baseFetch) },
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

async function renderAcceptTerms(baseFetch: typeof fetch) {
  const client = createTestClient(baseFetch);
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <KeyLowProvider client={client} queryClient={queryClient}>
      {children}
    </KeyLowProvider>
  );
  const { result } = await renderHook(() => useAcceptTerms(), { wrapper });

  await act(async () => {
    result.current.mutate("2026-12");
    await Promise.resolve();
  });

  return result;
}

describe("a request that gets no answer, seen from a repository, a hook and auth", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("should fail a mutation in the way a dropped connection does", async () => {
    const dropped = await renderAcceptTerms(droppedFetch);
    await waitFor(() => {
      expect(dropped.current.isError).toBe(true);
    });
    const silent = await renderAcceptTerms(silentFetch);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
    });

    await waitFor(() => {
      expect(silent.current.isError).toBe(true);
    });
    expect(silent.current.error?.message).toBe(dropped.current.error?.message);
    expect(silent.current.error?.message).toBe(
      `Could not accept the terms (TypeError: ${NETWORK_FAILURE_MESSAGE})`,
    );
    expect(silent.current.error?.cause).toEqual(dropped.current.error?.cause);
  });

  it("should keep a mutation pending until the bound has passed", async () => {
    const silent = await renderAcceptTerms(silentFetch);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS - 1);
    });

    expect(silent.current.isPending).toBe(true);
  });

  it("should fail an Edge Function call as a dropped connection does, which a screen reads as failed", async () => {
    const dropped = errorOf(invokeEdgeFunction(createTestClient(droppedFetch), "run-checkin"));
    const silent = errorOf(invokeEdgeFunction(createTestClient(silentFetch), "run-checkin"));
    await jest.advanceTimersByTimeAsync(FUNCTIONS_REQUEST_TIMEOUT_MS);

    expect((await silent).message).toBe((await dropped).message);
    expect(toEdgeErrorKind(await silent)).toBe("failed");
  });

  it("should fail a token refresh as a retryable network failure and keep the session", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const storedSession = JSON.stringify({
      access_token: "expired-access-token",
      refresh_token: "refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) - 60,
      user: { id: "user-id", aud: "authenticated" },
    });
    const storage = createMemoryStorage({ "sb-test-auth-token": storedSession });
    const client = createTestClient(silentFetch, storage);

    const outcome = client.auth.getSession();
    await jest.advanceTimersByTimeAsync(DEFAULT_REQUEST_TIMEOUT_MS);
    const { error } = await outcome;

    expect(isAuthRetryableFetchError(error)).toBe(true);
    expect(error).toHaveProperty("status", 0);
    expect(error?.message).toBe(NETWORK_FAILURE_MESSAGE);
    expect(storage.items.get("sb-test-auth-token")).toBe(storedSession);
  });
});
