import { PHOTO_MAX_BYTES } from "@keylow/core";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getPhotoFeatures, readPhoto } from "../../src/repos/photoLog";
import { createTestClient } from "../createTestClient";
import {
  PHOTO_FEATURES_URL,
  PHOTO_URL,
  TEST_PHOTO,
  base64OfSize,
  serverResults,
} from "../support/photoLog";

const server = setupServer();

let photoRequests: Request[] = [];
let photoBodies: unknown[] = [];

beforeAll(() => {
  server.listen({ onUnhandledFrame: "error" });
});
beforeEach(() => {
  photoRequests = [];
  photoBodies = [];
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => {
  server.close();
});

function answerPhoto(respond: () => Response | Promise<Response>) {
  server.use(
    http.post(PHOTO_URL, async ({ request }) => {
      photoRequests.push(request);
      photoBodies.push(await request.clone().json());
      return respond();
    }),
  );
}

describe("getPhotoFeatures", () => {
  it.each([true, false])("should return the server's answer of photo %s", async (photo) => {
    server.use(http.get(PHOTO_FEATURES_URL, () => HttpResponse.json({ photo })));

    await expect(getPhotoFeatures(createTestClient())).resolves.toEqual({ photo });
  });

  it("should throw with the HTTP status only when the route answers an error", async () => {
    server.use(
      http.get(PHOTO_FEATURES_URL, () =>
        HttpResponse.json({ error: { code: "internal", message: "Test rice" } }, { status: 500 }),
      ),
    );

    await expect(getPhotoFeatures(createTestClient())).rejects.toThrow(
      /^Could not check photo logging: the route answered 500$/,
    );
  });

  it("should throw when the answer is not the features contract", async () => {
    server.use(http.get(PHOTO_FEATURES_URL, () => HttpResponse.json({ photo: "yes" })));

    await expect(getPhotoFeatures(createTestClient())).rejects.toThrow(
      /^Could not check photo logging: the answer was not a feature list$/,
    );
  });

  it("should throw when the connection fails", async () => {
    server.use(http.get(PHOTO_FEATURES_URL, () => HttpResponse.error()));

    await expect(getPhotoFeatures(createTestClient())).rejects.toThrow(
      /^Could not check photo logging$/,
    );
  });
});

describe("readPhoto", () => {
  it("should post the image and nothing else as JSON", async () => {
    answerPhoto(() => HttpResponse.json({ kind: "no_food" }));

    await readPhoto(createTestClient(), TEST_PHOTO);

    expect(photoBodies).toEqual([{ image: TEST_PHOTO }]);
    expect(photoRequests[0]?.headers.get("content-type")).toBe("application/json");
  });

  it.each(serverResults)("should return a $kind answer unchanged", async (result) => {
    answerPhoto(() => HttpResponse.json(result));

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual(result);
  });

  it("should return the typed answer the server sends with an error status", async () => {
    answerPhoto(() => HttpResponse.json({ kind: "photo_off" }, { status: 403 }));

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({
      kind: "photo_off",
    });
  });

  it("should return failed when the body fails the contract", async () => {
    answerPhoto(() => HttpResponse.json({ kind: "foods", items: [] }));

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({ kind: "failed" });
  });

  it("should return failed when the body has a key the contract does not know", async () => {
    answerPhoto(() => HttpResponse.json({ kind: "no_food", extra: "Test rice" }));

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({ kind: "failed" });
  });

  it("should return failed when an error status carries an edge error and no result", async () => {
    answerPhoto(() =>
      HttpResponse.json(
        { error: { code: "invalid_request", message: "Test rice" } },
        { status: 400 },
      ),
    );

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({ kind: "failed" });
  });

  it("should return failed when the body is not JSON", async () => {
    answerPhoto(() => new HttpResponse("<html>Bad gateway</html>", { status: 502 }));

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({ kind: "failed" });
  });

  it("should return unreachable when the connection fails", async () => {
    answerPhoto(() => HttpResponse.error());

    await expect(readPhoto(createTestClient(), TEST_PHOTO)).resolves.toEqual({
      kind: "unreachable",
    });
  });

  describe("size", () => {
    it("should send a photo of exactly 1,500,000 bytes", async () => {
      answerPhoto(() => HttpResponse.json({ kind: "no_food" }));

      const outcome = await readPhoto(createTestClient(), base64OfSize(1_500_000));

      expect(PHOTO_MAX_BYTES).toBe(1_500_000);
      expect(outcome).toEqual({ kind: "no_food" });
      expect(photoRequests).toHaveLength(1);
    });

    it("should return too_large with no request for 1,500,001 bytes", async () => {
      answerPhoto(() => HttpResponse.json({ kind: "no_food" }));

      const outcome = await readPhoto(createTestClient(), base64OfSize(1_500_001));

      expect(outcome).toEqual({ kind: "too_large" });
      expect(photoRequests).toHaveLength(0);
    });

    it("should return too_large for 1,500,001 bytes written without padding", async () => {
      answerPhoto(() => HttpResponse.json({ kind: "no_food" }));

      const unpadded = base64OfSize(1_500_001).replace(/=+$/, "");
      const outcome = await readPhoto(createTestClient(), unpadded);

      expect(outcome).toEqual({ kind: "too_large" });
      expect(photoRequests).toHaveLength(0);
    });

    it("should count an unpadded string by its length, not by its padding", async () => {
      answerPhoto(() => HttpResponse.json({ kind: "no_food" }));

      const unpadded = base64OfSize(1_500_002).replace(/=+$/, "");
      const outcome = await readPhoto(createTestClient(), unpadded);

      expect(outcome).toEqual({ kind: "too_large" });
      expect(photoRequests).toHaveLength(0);
    });
  });

  describe("health data", () => {
    it("should log nothing and put no image or food word in any outcome, whatever the answer", async () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );
      const answers = [
        () => HttpResponse.json({ kind: "foods", items: [] }),
        () =>
          HttpResponse.json({ error: { code: "internal", message: "Test rice" } }, { status: 500 }),
        () => HttpResponse.error(),
      ];

      const outcomes = [];
      for (const answer of answers) {
        answerPhoto(answer);
        outcomes.push(await readPhoto(createTestClient(), TEST_PHOTO));
      }

      const everything = JSON.stringify(outcomes);
      expect(everything).not.toContain(TEST_PHOTO);
      expect(everything).not.toContain("Test rice");
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
      }
    });
  });
});
