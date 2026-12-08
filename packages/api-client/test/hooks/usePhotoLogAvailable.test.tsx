import { renderHook, waitFor } from "@testing-library/react";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  PHOTO_FEATURES_STALE_MS,
  usePhotoLogAvailable,
} from "../../src/hooks/usePhotoLogAvailable";
import { keys } from "../../src/queryKeys";
import { createTestClient } from "../createTestClient";
import { FUNCTIONS_URL } from "../support/assistantStream";
import { PHOTO_FEATURES_URL } from "../support/photoLog";
import { AUTH_USER_URL, SIGNED_IN_USER_ID, signInAs } from "../support/postgrest";
import { createWrapper } from "../support/wrapper";

const server = setupServer();

let featureRequests: Request[] = [];

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
  featureRequests = [];
  server.use(
    http.get(AUTH_USER_URL, () =>
      HttpResponse.json({ id: SIGNED_IN_USER_ID, aud: "authenticated", role: "authenticated" }),
    ),
  );
});
afterEach(() => {
  server.resetHandlers();
});
afterAll(() => {
  server.close();
});

function answerFeatures(respond: () => Response) {
  server.use(
    http.get(PHOTO_FEATURES_URL, ({ request }) => {
      featureRequests.push(request);
      return respond();
    }),
  );
}

async function renderAvailable(options?: { enabled?: boolean }) {
  const client = createTestClient();
  await signInAs(client, SIGNED_IN_USER_ID);
  const rendered = createWrapper(client, { functionsUrl: FUNCTIONS_URL });
  const hook = renderHook(() => usePhotoLogAvailable(options), { wrapper: rendered.wrapper });
  return { ...hook, queryClient: rendered.queryClient, wrapper: rendered.wrapper };
}

describe("PHOTO_FEATURES_STALE_MS", () => {
  it("should be 600_000, ten minutes", () => {
    expect(PHOTO_FEATURES_STALE_MS).toBe(600_000);
  });
});

describe("usePhotoLogAvailable", () => {
  it("should become true when the server says photo is on", async () => {
    answerFeatures(() => HttpResponse.json({ photo: true }));

    const { result } = await renderAvailable();

    await waitFor(() => {
      expect(result.current).toBe(true);
    });
  });

  it("should make no request and stay false while enabled is false, as before the Terms are accepted", async () => {
    answerFeatures(() => HttpResponse.json({ photo: true }));

    const { result } = await renderAvailable({ enabled: false });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(featureRequests).toHaveLength(0);
    expect(result.current).toBe(false);
  });

  it("should be false while the answer is loading", async () => {
    answerFeatures(() => HttpResponse.json({ photo: true }));

    const { result } = await renderAvailable();

    expect(result.current).toBe(false);
    await waitFor(() => {
      expect(featureRequests).toHaveLength(1);
    });
  });

  it("should stay false when the server says photo is off", async () => {
    answerFeatures(() => HttpResponse.json({ photo: false }));

    const { result, queryClient } = await renderAvailable();

    await waitFor(() => {
      expect(queryClient.getQueryState(keys.assistant.photoFeatures)?.status).toBe("success");
    });
    expect(result.current).toBe(false);
  });

  it("should stay false when the route answers a 500", async () => {
    answerFeatures(() => HttpResponse.json({ error: { code: "internal" } }, { status: 500 }));

    const { result, queryClient } = await renderAvailable();

    await waitFor(() => {
      expect(queryClient.getQueryState(keys.assistant.photoFeatures)?.status).toBe("error");
    });
    expect(result.current).toBe(false);
  });

  it("should stay false when the body is malformed", async () => {
    answerFeatures(() => HttpResponse.json({ photo: "yes" }));

    const { result, queryClient } = await renderAvailable();

    await waitFor(() => {
      expect(queryClient.getQueryState(keys.assistant.photoFeatures)?.status).toBe("error");
    });
    expect(result.current).toBe(false);
  });

  it("should stay false when the connection fails", async () => {
    answerFeatures(() => HttpResponse.error());

    const { result, queryClient } = await renderAvailable();

    await waitFor(() => {
      expect(queryClient.getQueryState(keys.assistant.photoFeatures)?.status).toBe("error");
    });
    expect(result.current).toBe(false);
  });

  it("should ask the features route with the session's access token", async () => {
    answerFeatures(() => HttpResponse.json({ photo: true }));

    await renderAvailable();

    await waitFor(() => {
      expect(featureRequests).toHaveLength(1);
    });
    expect(featureRequests[0]?.headers.get("authorization")).toMatch(/^Bearer .+\..+\..+$/);
  });

  describe("staleness", () => {
    const MINUTE_MS = 60_000;

    afterEach(() => {
      vi.useRealTimers();
    });

    it("should ask again only once the answer is ten minutes old", async () => {
      vi.useFakeTimers({ toFake: ["Date"] });
      answerFeatures(() => HttpResponse.json({ photo: true }));
      const first = await renderAvailable();
      await waitFor(() => {
        expect(first.result.current).toBe(true);
      });

      vi.setSystemTime(Date.now() + 9 * MINUTE_MS);
      renderHook(() => usePhotoLogAvailable(), { wrapper: first.wrapper });
      await new Promise((settle) => setTimeout(settle, 50));
      expect(featureRequests).toHaveLength(1);

      vi.setSystemTime(Date.now() + 2 * MINUTE_MS);
      renderHook(() => usePhotoLogAvailable(), { wrapper: first.wrapper });
      await waitFor(() => {
        expect(featureRequests).toHaveLength(2);
      });
    });
  });

  it("should not ask again while the answer is under ten minutes old", async () => {
    answerFeatures(() => HttpResponse.json({ photo: true }));
    const first = await renderAvailable();
    await waitFor(() => {
      expect(first.result.current).toBe(true);
    });

    const second = renderHook(() => usePhotoLogAvailable(), { wrapper: first.wrapper });

    expect(second.result.current).toBe(true);
    expect(featureRequests).toHaveLength(1);
  });

  it("should read the last answer from the cache, which is what a persisted cache restores", async () => {
    const client = createTestClient();
    await signInAs(client, SIGNED_IN_USER_ID);
    const { wrapper, queryClient } = createWrapper(client, { functionsUrl: FUNCTIONS_URL });
    queryClient.setQueryData(keys.assistant.photoFeatures, { photo: true });

    const { result } = renderHook(() => usePhotoLogAvailable(), { wrapper });

    expect(result.current).toBe(true);
  });

  it("should keep its key under the assistant family so one invalidation refreshes it", () => {
    expect(keys.assistant.photoFeatures).toEqual(["assistant", "photo-features"]);
  });
});
