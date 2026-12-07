import { createTimeoutFetch } from "../lib/requestTimeout";
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  FUNCTIONS_REQUEST_TIMEOUT_MS,
  SIGN_OUT_REQUEST_TIMEOUT_MS,
  STORAGE_REQUEST_TIMEOUT_MS,
  TIMEOUT_ERROR_MESSAGE,
} from "../lib/requestTimeout/constants";

const API_URL = "http://192.168.1.10:54321";
const TIMED_OUT = { name: "AbortError", message: TIMEOUT_ERROR_MESSAGE };

type FetchArguments = Parameters<typeof fetch>;

/** A fetch that never answers, and rejects with an AbortError when the signal it was given aborts. */
function silentFetch() {
  const seenSignals: AbortSignal[] = [];
  const baseFetch = jest.fn((_input: FetchArguments[0], init?: FetchArguments[1]) => {
    const signal = init?.signal;
    if (signal) {
      seenSignals.push(signal);
    }
    return new Promise<Response>((_resolve, reject) => {
      const fail = () => {
        reject(new DOMException("Aborted", "AbortError"));
      };
      if (signal?.aborted) {
        fail();
      }
      signal?.addEventListener("abort", fail);
    });
  });
  return { baseFetch, seenSignals };
}

describe("createTimeoutFetch", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("the bound", () => {
    it("should fail a request that gets no answer once the default bound has passed", async () => {
      const { baseFetch } = silentFetch();
      const timeoutFetch = createTimeoutFetch(baseFetch);
      const outcome = timeoutFetch(`${API_URL}/rest/v1/profiles`).catch((error: unknown) => error);

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS - 1);
      await Promise.resolve();
      expect(baseFetch.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);

      jest.advanceTimersByTime(1);

      await expect(outcome).resolves.toMatchObject(TIMED_OUT);
    });

    it("should fail with an error named AbortError and a fixed message, so postgrest-js does not retry it", async () => {
      const { baseFetch } = silentFetch();
      const timeoutFetch = createTimeoutFetch(baseFetch);
      const outcome = timeoutFetch(`${API_URL}/rest/v1/profiles?select=nickname&id=eq.7`);

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject({
        name: "AbortError",
        message: TIMEOUT_ERROR_MESSAGE,
      });
    });

    it("should give an auth request the default bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(
        `${API_URL}/auth/v1/token?grant_type=refresh_token`,
      );

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });
  });

  describe("a request that is long on purpose", () => {
    it("should give an Edge Function request its own longer bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/functions/v1/run-checkin`);
      const settled = jest.fn();
      outcome.catch(settled);

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);
      await Promise.resolve();
      expect(settled).not.toHaveBeenCalled();

      jest.advanceTimersByTime(FUNCTIONS_REQUEST_TIMEOUT_MS - DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should give a storage request its own longer bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/storage/v1/object/photos/a.jpg`);
      const settled = jest.fn();
      outcome.catch(settled);

      jest.advanceTimersByTime(FUNCTIONS_REQUEST_TIMEOUT_MS);
      await Promise.resolve();
      expect(settled).not.toHaveBeenCalled();

      jest.advanceTimersByTime(STORAGE_REQUEST_TIMEOUT_MS - FUNCTIONS_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should read the path and not the query, so a query cannot pick a longer bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(
        `${API_URL}/rest/v1/profiles?note=/functions/v1/`,
      );

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should give sign out its own shorter bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/auth/v1/logout?scope=local`, {
        method: "POST",
      });

      jest.advanceTimersByTime(SIGN_OUT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should give a URL with no path the default bound", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(API_URL);

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should read the path of a URL object", async () => {
      const { baseFetch } = silentFetch();
      const outcome = createTimeoutFetch(baseFetch)(new URL(`${API_URL}/rest/v1/profiles`));

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });
  });

  describe("a request that answers in time", () => {
    it("should hand back the response untouched", async () => {
      const response = new Response("{}");
      const timeoutFetch = createTimeoutFetch(jest.fn(() => Promise.resolve(response)));

      await expect(timeoutFetch(`${API_URL}/rest/v1/profiles`)).resolves.toBe(response);
    });

    it("should clear its timer, so nothing is left pending", async () => {
      const timeoutFetch = createTimeoutFetch(jest.fn(() => Promise.resolve(new Response("{}"))));

      await timeoutFetch(`${API_URL}/rest/v1/profiles`);

      expect(jest.getTimerCount()).toBe(0);
    });

    it("should clear its timer when the request fails with its own error", async () => {
      const failure = new TypeError("Network request failed");
      const timeoutFetch = createTimeoutFetch(jest.fn(() => Promise.reject(failure)));

      await expect(timeoutFetch(`${API_URL}/rest/v1/profiles`)).rejects.toBe(failure);
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should pass the method, headers and body on", async () => {
      const baseFetch = jest.fn((_input: FetchArguments[0], _init?: FetchArguments[1]) =>
        Promise.resolve(new Response("{}")),
      );
      const timeoutFetch = createTimeoutFetch(baseFetch);

      await timeoutFetch(`${API_URL}/rest/v1/rpc/accept_terms`, {
        method: "POST",
        headers: { apikey: "key" },
        body: "{}",
      });

      expect(baseFetch).toHaveBeenCalledWith(
        `${API_URL}/rest/v1/rpc/accept_terms`,
        expect.objectContaining({ method: "POST", headers: { apikey: "key" }, body: "{}" }),
      );
    });
  });

  describe("the caller's own signal", () => {
    it("should still abort the request, with the caller's own error and not a network failure", async () => {
      const { baseFetch } = silentFetch();
      const caller = new AbortController();
      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/rest/v1/profiles`, {
        signal: caller.signal,
      }).catch((error: unknown) => error);

      caller.abort();

      const error = await outcome;
      expect(error).toBeInstanceOf(DOMException);
      expect(error).toHaveProperty("name", "AbortError");
      expect(error).toHaveProperty("message", "Aborted");
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should hand an already aborted signal on, so the request fails at once", async () => {
      const { baseFetch } = silentFetch();
      const caller = new AbortController();
      caller.abort();

      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/rest/v1/profiles`, {
        signal: caller.signal,
      });

      await expect(outcome).rejects.toHaveProperty("message", "Aborted");
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should respect the signal of a Request object that has no init signal", async () => {
      const { baseFetch } = silentFetch();
      const caller = new AbortController();
      const outcome = createTimeoutFetch(baseFetch)(
        new Request(`${API_URL}/rest/v1/profiles`, { signal: caller.signal }),
      ).catch((error: unknown) => error);

      caller.abort();

      expect(await outcome).toHaveProperty("message", "Aborted");
      expect(jest.getTimerCount()).toBe(0);
    });

    it("should still time out a request whose caller passed a signal that never aborts", async () => {
      const { baseFetch } = silentFetch();
      const caller = new AbortController();
      const outcome = createTimeoutFetch(baseFetch)(`${API_URL}/rest/v1/profiles`, {
        signal: caller.signal,
      });

      jest.advanceTimersByTime(DEFAULT_REQUEST_TIMEOUT_MS);

      await expect(outcome).rejects.toMatchObject(TIMED_OUT);
    });

    it("should stop listening to the caller's signal once the request settles", async () => {
      const caller = new AbortController();
      const removeListener = jest.spyOn(caller.signal, "removeEventListener");
      const timeoutFetch = createTimeoutFetch(jest.fn(() => Promise.resolve(new Response("{}"))));

      await timeoutFetch(`${API_URL}/rest/v1/profiles`, { signal: caller.signal });

      expect(removeListener).toHaveBeenCalledWith("abort", expect.any(Function));
    });
  });
});
