import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { readPhoto } from "../../src/repos/photoLog";
import { createTestClient } from "../createTestClient";
import { OTHER_TEST_PHOTO, PHOTO_URL, TEST_PHOTO, deferred } from "../support/photoLog";

// Kept apart from photoLog.test.ts: MSW stops passing an abort on to the handler's request after a run of
// earlier requests in the same file, so the one test that watches the request abort has a file of its own.
const server = setupServer();

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

describe("readPhoto cancelling", () => {
  it("should return cancelled, and abort the request, when the signal aborts while it is pending", async () => {
    const received = deferred<AbortSignal>();
    server.use(
      http.post(PHOTO_URL, ({ request }) => {
        received.resolve(request.signal);
        return new Promise<Response>(() => undefined);
      }),
    );
    const controller = new AbortController();

    const pending = readPhoto(createTestClient(), TEST_PHOTO, controller.signal);
    const requestSignal = await received.promise;
    controller.abort();

    await expect(pending).resolves.toEqual({ kind: "cancelled" });
    await vi.waitFor(() => {
      expect(requestSignal.aborted).toBe(true);
    });
  });

  it("should return cancelled with no request when the signal is already aborted", async () => {
    const requests: Request[] = [];
    server.use(
      http.post(PHOTO_URL, ({ request }) => {
        requests.push(request);
        return HttpResponse.json({ kind: "no_food" });
      }),
    );

    const outcome = await readPhoto(createTestClient(), TEST_PHOTO, AbortSignal.abort());

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(requests).toHaveLength(0);
  });

  it("should return cancelled, never the answer, when the signal aborts as the answer arrives", async () => {
    const controller = new AbortController();
    server.use(
      http.post(PHOTO_URL, () => {
        controller.abort();
        return HttpResponse.json({ kind: "no_food" });
      }),
    );

    await expect(
      readPhoto(createTestClient(), OTHER_TEST_PHOTO, controller.signal),
    ).resolves.toEqual({ kind: "cancelled" });
  });
});
