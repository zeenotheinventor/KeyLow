import { PHOTO_MAX_BYTES } from "@keylow/core";
import { createClient } from "@supabase/supabase-js";
import { dehydrate, onlineManager } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { usePhotoRead } from "../../src/hooks/usePhotoRead";
import { keys } from "../../src/queryKeys";
import { createTestClient } from "../createTestClient";
import { FUNCTIONS_URL } from "../support/assistantStream";
import {
  OTHER_TEST_PHOTO,
  PHOTO_URL,
  TEST_PHOTO,
  base64OfSize,
  deferred,
  serverResults,
} from "../support/photoLog";
import { AUTH_USER_URL, SIGNED_IN_USER_ID, signInAs } from "../support/postgrest";
import { createWrapper } from "../support/wrapper";

import type { Database } from "../../src/database.types";
import type { PhotoClientOutcome, PhotoReadResult } from "@keylow/core";

const server = setupServer();

let photoRequests: Request[] = [];

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
  photoRequests = [];
  server.use(
    http.get(AUTH_USER_URL, () =>
      HttpResponse.json({ id: SIGNED_IN_USER_ID, aud: "authenticated", role: "authenticated" }),
    ),
  );
});
afterEach(() => {
  server.resetHandlers();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});
afterAll(() => {
  server.close();
});

function answerPhoto(respond: (request: Request) => Response | Promise<Response>) {
  server.use(
    http.post(PHOTO_URL, ({ request }) => {
      photoRequests.push(request);
      return respond(request);
    }),
  );
}

const answerWith = (result: PhotoReadResult) => {
  answerPhoto(() => HttpResponse.json(result));
};

/** The first request is held until the test answers it, and every later one is answered `unclear`. */
function holdFirstRequest() {
  const received = deferred<null>();
  const held = deferred<Response>();
  let requestCount = 0;
  server.use(
    http.post(PHOTO_URL, () => {
      requestCount += 1;
      if (requestCount > 1) {
        return HttpResponse.json({ kind: "unclear" });
      }
      received.resolve(null);
      return held.promise;
    }),
  );

  return { received: received.promise, answer: held.resolve };
}

async function renderPhotoRead() {
  const client = createTestClient();
  await signInAs(client, SIGNED_IN_USER_ID);
  const rendered = createWrapper(client, { functionsUrl: FUNCTIONS_URL });
  const hook = renderHook(() => usePhotoRead(), { wrapper: rendered.wrapper });
  return { ...hook, queryClient: rendered.queryClient };
}

describe("usePhotoRead", () => {
  it("should post the photo with the session's access token", async () => {
    answerWith({ kind: "no_food" });
    const { result } = await renderPhotoRead();

    await act(() => result.current.read(TEST_PHOTO));

    expect(photoRequests).toHaveLength(1);
    expect(photoRequests[0]?.headers.get("authorization")).toMatch(/^Bearer .+\..+\..+$/);
  });

  it.each(serverResults)(
    "should return a $kind answer from the server unchanged",
    async (result) => {
      answerWith(result);
      const { result: hook } = await renderPhotoRead();

      let outcome: PhotoClientOutcome | undefined;
      await act(async () => {
        outcome = await hook.current.read(TEST_PHOTO);
      });

      expect(outcome).toEqual(result);
    },
  );

  it("should return failed when the body fails the contract", async () => {
    answerPhoto(() => HttpResponse.json({ kind: "foods", items: [{ status: "matched" }] }));
    const { result } = await renderPhotoRead();

    await expect(act(() => result.current.read(TEST_PHOTO))).resolves.toEqual({ kind: "failed" });
  });

  describe("offline", () => {
    it("should return offline with no request when the device is offline", async () => {
      answerWith({ kind: "no_food" });
      const { result } = await renderPhotoRead();
      onlineManager.setOnline(false);

      await expect(act(() => result.current.read(TEST_PHOTO))).resolves.toEqual({
        kind: "offline",
      });
      expect(photoRequests).toHaveLength(0);
    });

    it("should return offline when the request fails and the device is offline afterwards", async () => {
      answerPhoto(() => {
        onlineManager.setOnline(false);
        return HttpResponse.error();
      });
      const { result } = await renderPhotoRead();

      await expect(act(() => result.current.read(TEST_PHOTO))).resolves.toEqual({
        kind: "offline",
      });
    });

    it("should return timed_out when the request fails and the device is still online", async () => {
      answerPhoto(() => HttpResponse.error());
      const { result } = await renderPhotoRead();

      await expect(act(() => result.current.read(TEST_PHOTO))).resolves.toEqual({
        kind: "timed_out",
      });
    });
  });

  describe("size", () => {
    it("should return too_large with no request for 1,500,001 bytes", async () => {
      answerWith({ kind: "no_food" });
      const { result } = await renderPhotoRead();

      await expect(act(() => result.current.read(base64OfSize(1_500_001)))).resolves.toEqual({
        kind: "too_large",
      });
      expect(photoRequests).toHaveLength(0);
    });

    it("should send 1,500,000 bytes", async () => {
      answerWith({ kind: "no_food" });
      const { result } = await renderPhotoRead();

      await expect(act(() => result.current.read(base64OfSize(PHOTO_MAX_BYTES)))).resolves.toEqual({
        kind: "no_food",
      });
      expect(photoRequests).toHaveLength(1);
    });
  });

  describe("one photo, one turn", () => {
    it("should send one request and give the same promise for two reads in the same tick", async () => {
      answerWith({ kind: "unclear" });
      const { result } = await renderPhotoRead();

      let first: Promise<PhotoClientOutcome> | undefined;
      let second: Promise<PhotoClientOutcome> | undefined;
      await act(async () => {
        first = result.current.read(TEST_PHOTO);
        second = result.current.read(TEST_PHOTO);
        await Promise.all([first, second]);
      });

      expect(second).toBe(first);
      await expect(first).resolves.toEqual({ kind: "unclear" });
      expect(photoRequests).toHaveLength(1);
    });

    it("should give a second read, even of another photo, the pending read's promise", async () => {
      answerWith({ kind: "unclear" });
      const { result } = await renderPhotoRead();

      let first: Promise<PhotoClientOutcome> | undefined;
      let second: Promise<PhotoClientOutcome> | undefined;
      await act(async () => {
        first = result.current.read(TEST_PHOTO);
        second = result.current.read(OTHER_TEST_PHOTO);
        await Promise.all([first, second]);
      });

      expect(second).toBe(first);
      expect(photoRequests).toHaveLength(1);
    });

    it("should start a new request for a read after the first has settled", async () => {
      answerWith({ kind: "unclear" });
      const { result } = await renderPhotoRead();

      await act(() => result.current.read(TEST_PHOTO));
      await act(() => result.current.read(TEST_PHOTO));

      expect(photoRequests).toHaveLength(2);
    });

    it("should start a new request after a read that failed", async () => {
      answerPhoto(() => HttpResponse.error());
      const { result } = await renderPhotoRead();

      await act(() => result.current.read(TEST_PHOTO));
      await act(() => result.current.read(TEST_PHOTO));

      expect(photoRequests).toHaveLength(2);
    });
  });

  describe("isReading", () => {
    it("should be true from the request until its answer, and false before and after", async () => {
      const release = deferred<null>();
      answerPhoto(async () => {
        await release.promise;
        return HttpResponse.json({ kind: "no_food" });
      });
      const { result } = await renderPhotoRead();
      expect(result.current.isReading).toBe(false);

      let pending: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        pending = result.current.read(TEST_PHOTO);
      });
      expect(result.current.isReading).toBe(true);

      release.resolve(null);
      await act(async () => {
        await pending;
      });
      expect(result.current.isReading).toBe(false);
    });

    it("should stay false for an offline answer and a too large answer", async () => {
      const { result } = await renderPhotoRead();

      onlineManager.setOnline(false);
      await act(() => result.current.read(TEST_PHOTO));
      onlineManager.setOnline(true);
      await act(() => result.current.read(base64OfSize(1_500_001)));

      expect(result.current.isReading).toBe(false);
    });
  });

  describe("consent", () => {
    it("should mark the assistant status stale for a consent_needed notice", async () => {
      answerWith({ kind: "notice", notice: { code: "consent_needed" } });
      const { result, queryClient } = await renderPhotoRead();
      queryClient.setQueryData(keys.assistant.status, { notice: null });

      await act(() => result.current.read(TEST_PHOTO));

      expect(queryClient.getQueryState(keys.assistant.status)?.isInvalidated).toBe(true);
    });

    it("should leave the assistant status alone for any other notice", async () => {
      answerWith({
        kind: "notice",
        notice: { code: "day_limit", resetsAt: "2026-12-08T00:00:00Z" },
      });
      const { result, queryClient } = await renderPhotoRead();
      queryClient.setQueryData(keys.assistant.status, { notice: null });

      await act(() => result.current.read(TEST_PHOTO));

      expect(queryClient.getQueryState(keys.assistant.status)?.isInvalidated).toBe(false);
    });
  });

  describe("cancelling", () => {
    it("should keep a retake reading while the cancelled request settles late", async () => {
      const received = [deferred<null>(), deferred<null>()];
      const answers = [deferred<Response>(), deferred<Response>()];
      let requestCount = 0;
      server.use(
        http.post(PHOTO_URL, () => {
          const index = requestCount;
          requestCount += 1;
          received[index]?.resolve(null);
          return answers[index]?.promise ?? HttpResponse.json({ kind: "failed" });
        }),
      );
      const { result } = await renderPhotoRead();
      const controller = new AbortController();

      let first: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        first = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      await received[0]?.promise;
      let retake: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        controller.abort();
        retake = result.current.read(OTHER_TEST_PHOTO);
      });
      await received[1]?.promise;
      await expect(first).resolves.toEqual({ kind: "cancelled" });

      await act(async () => {
        answers[0]?.resolve(HttpResponse.json({ kind: "no_food" }));
        await new Promise((settle) => setTimeout(settle, 50));
      });

      expect(result.current.isReading).toBe(true);
      let joined: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        joined = result.current.read(TEST_PHOTO);
      });
      expect(joined).toBe(retake);
      expect(requestCount).toBe(2);

      await act(async () => {
        answers[1]?.resolve(HttpResponse.json({ kind: "unclear" }));
        await retake;
      });

      await expect(retake).resolves.toEqual({ kind: "unclear" });
      expect(result.current.isReading).toBe(false);
    });

    it("should resolve cancelled at once when the fetch ignores the signal and never settles", async () => {
      const lateAnswers = [deferred<Response>()];
      let fetchCount = 0;
      const client = createClient<Database>("http://127.0.0.1:54321", "test-anon-key", {
        auth: { storageKey: `test-${crypto.randomUUID()}` },
        global: {
          fetch: () => {
            fetchCount += 1;
            return fetchCount === 1
              ? (lateAnswers[0]?.promise ?? new Promise<Response>(() => undefined))
              : Promise.resolve(HttpResponse.json({ kind: "no_food" }));
          },
        },
      });
      const { wrapper } = createWrapper(client, { functionsUrl: FUNCTIONS_URL });
      const { result } = renderHook(() => usePhotoRead(), { wrapper });
      const controller = new AbortController();

      let cancelled: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        cancelled = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      expect(result.current.isReading).toBe(true);
      act(() => {
        controller.abort();
      });

      await expect(cancelled).resolves.toEqual({ kind: "cancelled" });
      expect(result.current.isReading).toBe(false);

      let retake: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        retake = result.current.read(OTHER_TEST_PHOTO);
      });
      await act(async () => {
        lateAnswers[0]?.resolve(HttpResponse.json({ kind: "unclear" }));
        await retake;
      });
      await expect(retake).resolves.toEqual({ kind: "no_food" });
      expect(result.current.isReading).toBe(false);
    });

    it("should return cancelled for an aborted signal, whatever else is wrong", async () => {
      answerWith({ kind: "no_food" });
      const { result } = await renderPhotoRead();

      onlineManager.setOnline(false);
      await expect(
        act(() => result.current.read(TEST_PHOTO, { signal: AbortSignal.abort() })),
      ).resolves.toEqual({ kind: "cancelled" });
      onlineManager.setOnline(true);
      await expect(
        act(() => result.current.read(base64OfSize(1_500_001), { signal: AbortSignal.abort() })),
      ).resolves.toEqual({ kind: "cancelled" });
      expect(photoRequests).toHaveLength(0);
    });

    it("should resolve cancelled, abort the request, and send a new request for the next read", async () => {
      const received = deferred<AbortSignal>();
      let requestCount = 0;
      server.use(
        http.post(PHOTO_URL, ({ request }) => {
          requestCount += 1;
          if (requestCount === 1) {
            received.resolve(request.signal);
            return new Promise<Response>(() => undefined);
          }
          return HttpResponse.json({ kind: "no_food" });
        }),
      );
      const { result } = await renderPhotoRead();
      const controller = new AbortController();

      let cancelled: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        cancelled = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      const requestSignal = await received.promise;
      act(() => {
        controller.abort();
      });

      await expect(cancelled).resolves.toEqual({ kind: "cancelled" });
      await vi.waitFor(() => {
        expect(requestSignal.aborted).toBe(true);
      });
      expect(result.current.isReading).toBe(false);

      await expect(act(() => result.current.read(OTHER_TEST_PHOTO))).resolves.toEqual({
        kind: "no_food",
      });
      expect(requestCount).toBe(2);
    });

    it("should release the pending read at once, so a retake sends a new request while the old one is still unanswered", async () => {
      const first = holdFirstRequest();
      const { result } = await renderPhotoRead();
      const controller = new AbortController();

      let cancelled: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        cancelled = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      await first.received;
      let retake: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        controller.abort();
        retake = result.current.read(OTHER_TEST_PHOTO);
      });

      expect(retake).not.toBe(cancelled);
      await expect(cancelled).resolves.toEqual({ kind: "cancelled" });
      await expect(retake).resolves.toEqual({ kind: "unclear" });
    });

    it("should not report an abort as offline or timed_out, even when the device is offline afterwards", async () => {
      server.use(http.post(PHOTO_URL, () => new Promise<Response>(() => undefined)));
      const { result } = await renderPhotoRead();
      const controller = new AbortController();

      let cancelled: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        cancelled = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      onlineManager.setOnline(false);
      act(() => {
        controller.abort();
      });

      await expect(cancelled).resolves.toEqual({ kind: "cancelled" });
    });

    it("should return cancelled with no request for a signal that is already aborted", async () => {
      answerWith({ kind: "no_food" });
      const { result } = await renderPhotoRead();

      await expect(
        act(() => result.current.read(TEST_PHOTO, { signal: AbortSignal.abort() })),
      ).resolves.toEqual({ kind: "cancelled" });
      expect(photoRequests).toHaveLength(0);
      expect(result.current.isReading).toBe(false);
    });

    it("should never give a retake the cancelled photo's answer", async () => {
      const first = holdFirstRequest();
      const { result } = await renderPhotoRead();
      const controller = new AbortController();

      let cancelled: Promise<PhotoClientOutcome> | undefined;
      act(() => {
        cancelled = result.current.read(TEST_PHOTO, { signal: controller.signal });
      });
      await first.received;
      act(() => {
        controller.abort();
      });
      first.answer(HttpResponse.json({ kind: "no_food" }));

      await expect(cancelled).resolves.toEqual({ kind: "cancelled" });
      await expect(act(() => result.current.read(OTHER_TEST_PHOTO))).resolves.toEqual({
        kind: "unclear",
      });
    });
  });

  describe("health data", () => {
    it("should keep the photo and the foods out of the query cache, the mutation cache and a persisted dump", async () => {
      answerWith(serverResults[0] ?? { kind: "failed" });
      const { result, queryClient } = await renderPhotoRead();

      await act(() => result.current.read(TEST_PHOTO));

      expect(queryClient.getQueryCache().getAll()).toEqual([]);
      expect(queryClient.getMutationCache().getAll()).toEqual([]);
      const persisted = JSON.stringify(
        dehydrate(queryClient, {
          shouldDehydrateQuery: () => true,
          shouldDehydrateMutation: () => true,
        }),
      );
      expect(persisted).not.toContain(TEST_PHOTO);
      expect(persisted).not.toContain("Test rice");
    });

    it("should log nothing, whatever the answer", async () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );
      const { result } = await renderPhotoRead();

      for (const respond of [
        () => HttpResponse.json(serverResults[0] ?? { kind: "failed" }),
        () => HttpResponse.json({ kind: "foods", items: [{ words: "Test rice" }] }),
        () => HttpResponse.error(),
      ]) {
        server.use(http.post(PHOTO_URL, respond));
        await act(() => result.current.read(TEST_PHOTO));
      }

      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    });
  });
});
