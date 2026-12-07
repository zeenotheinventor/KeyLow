import { assert, assertEquals, assertFalse, assertStringIncludes } from "@std/assert";

import {
  base64Of,
  jpegHoldingMarker,
  jpegOf,
  newMarker,
} from "../_shared/assistant/photoTesting.ts";
import { spyOnConsole } from "../_shared/assistant/testing.ts";
import { error } from "../_shared/http.ts";
import { createAssistantHandler } from "./routes.ts";

import type { PhotoReadResult } from "../_shared/core.ts";
import type { AccessStore } from "./gates.ts";
import type { AssistantDependencies } from "./routes.ts";

const userId = "00000000-0000-4000-8000-0000000000a1";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Environment = Record<string, string | undefined>;

// Sets the function secrets for one test and puts them back, because the routes read them per request.
async function withEnvironment(values: Environment, run: () => Promise<void>): Promise<void> {
  const names = ["ASSISTANT_DISABLED", "ASSISTANT_PHOTO"];
  const before = names.map((name) => [name, Deno.env.get(name)] as const);
  for (const name of names) {
    const value = values[name];
    if (value === undefined) {
      Deno.env.delete(name);
    } else {
      Deno.env.set(name, value);
    }
  }
  try {
    await run();
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) {
        Deno.env.delete(name);
      } else {
        Deno.env.set(name, value);
      }
    }
  }
}

type Options = {
  consented?: boolean;
  turnsLeft?: number;
  signedIn?: boolean;
  result?: PhotoReadResult;
};

function fake(options: Options = {}) {
  const { consented = true, turnsLeft = 15, result = { kind: "no_food" } } = options;
  const calls: string[] = [];
  const consumed: number[] = [];
  const read: { turnId: string; image: string; userId: string }[] = [];
  const access: AccessStore = {
    hasConsented: () => {
      calls.push("consent");
      return Promise.resolve(consented);
    },
    hasEntitlement: () => Promise.resolve(true),
    dailyTurns: () => Promise.resolve(15),
    consumeTurn: (_user, limit) => {
      consumed.push(limit);
      return Promise.resolve(consumed.length <= turnsLeft);
    },
    turnsStartedSince: () => Promise.resolve(0),
    spendThisMonth: () => Promise.resolve(0),
  };
  const unused = () => Promise.reject(new Error("a photo does not call this"));
  const dependencies: AssistantDependencies = {
    authenticate: () =>
      Promise.resolve(
        options.signedIn === false ? error("unauthorized", "Sign in.") : { id: userId },
      ),
    access,
    turns: {
      createConversation: unused,
      ownsConversation: unused,
      startTurn: unused,
      appendMessages: unused,
      setUserMessageContent: unused,
      readConversation: unused,
      readCompactionState: unused,
      storeCompaction: unused,
      readTimeZone: unused,
      finishTurn: unused,
      turnHasAction: unused,
    },
    undoWith: () => unused,
    runTurn: unused,
    readPhotoWith: (_request, forUser) => (input) => {
      read.push({ ...input, userId: forUser });
      return Promise.resolve(result);
    },
    runInBackground: () => {},
    now: () => new Date("2026-12-07T10:00:00Z"),
    report: () => {},
  };
  return { handler: createAssistantHandler(dependencies), calls, consumed, read };
}

const photoRequest = (image: string) =>
  new Request("http://localhost/functions/v1/assistant/photo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image }),
  });
const goodImage = base64Of(jpegOf());
const on = { ASSISTANT_PHOTO: "1" };

Deno.test(
  "features answers true only when the photo switch is on and the kill switch is empty",
  async () => {
    const cases: [Environment, boolean][] = [
      [{}, false],
      [{ ASSISTANT_PHOTO: "0" }, false],
      [{ ASSISTANT_PHOTO: "" }, false],
      [{ ASSISTANT_PHOTO: "1" }, true],
      [{ ASSISTANT_PHOTO: " TRUE " }, true],
      [{ ASSISTANT_PHOTO: "1", ASSISTANT_DISABLED: "1" }, false],
      [{ ASSISTANT_PHOTO: "1", ASSISTANT_DISABLED: "" }, true],
    ];
    for (const [environment, expected] of cases) {
      await withEnvironment(environment, async () => {
        const { handler, calls, consumed } = fake();

        const response = await handler(
          new Request("http://localhost/functions/v1/assistant/features"),
        );

        assertEquals(response.status, 200);
        assertEquals(await response.json(), { photo: expected }, JSON.stringify(environment));
        // No gate and no query: the route is cheap to poll.
        assertEquals([calls, consumed], [[], []]);
      });
    }
  },
);

Deno.test("features needs a sign-in, and is a GET", async () => {
  await withEnvironment(on, async () => {
    const signedOut = await fake({ signedIn: false }).handler(
      new Request("http://localhost/functions/v1/assistant/features"),
    );
    const posted = await fake().handler(
      new Request("http://localhost/functions/v1/assistant/features", { method: "POST" }),
    );

    assertEquals(signedOut.status, 401);
    assertEquals(posted.status, 404);
  });
});

Deno.test("with the photo switch off the route answers photo_off and uses no turn", async () => {
  await withEnvironment({}, async () => {
    const { handler, consumed, calls, read } = fake();

    const response = await handler(photoRequest(goodImage));

    assertEquals(await response.json(), { kind: "photo_off" });
    assertEquals([consumed, calls, read], [[], [], []]);
  });
});

Deno.test("the kill switch comes before the photo switch", async () => {
  await withEnvironment({ ASSISTANT_DISABLED: "1" }, async () => {
    const { handler, consumed } = fake();

    const response = await handler(photoRequest(goodImage));

    assertEquals(await response.json(), { kind: "notice", notice: { code: "switched_off" } });
    assertEquals(consumed, []);
  });
});

Deno.test("a photo that is too large, not a photo or not a request uses no turn", async () => {
  await withEnvironment(on, async () => {
    const png = base64Of(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]));
    const wide = base64Of(jpegOf({ width: 2000, height: 1500 }));
    for (const [body, kind] of [
      [png, "not_a_photo"],
      [wide, "too_large"],
      ["A".repeat(2_100_000), "too_large"],
    ] as const) {
      const { handler, consumed, read } = fake();

      const response = await handler(photoRequest(body));

      assertEquals(response.status, 200);
      assertEquals(await response.json(), { kind });
      assertEquals([consumed, read], [[], []]);
    }
    const { handler, consumed } = fake();
    const invalid = await handler(
      new Request("http://localhost/functions/v1/assistant/photo", {
        method: "POST",
        body: "not json",
      }),
    );
    assertEquals(invalid.status, 400);
    assertStringIncludes(await invalid.text(), "invalid_request");
    assertEquals(consumed, []);
  });
});

Deno.test(
  "a JPEG with no scan or no end of image is not_a_photo, with no turn used and no model call",
  async () => {
    await withEnvironment(on, async () => {
      for (const options of [{ withScan: false }, { withEnd: false }]) {
        const { handler, consumed, read } = fake();

        const response = await handler(photoRequest(base64Of(jpegOf(options))));

        assertEquals(await response.json(), { kind: "not_a_photo" });
        assertEquals([consumed, read], [[], []]);
      }
    });
  },
);

Deno.test(
  "a person who has not consented gets consent_needed and the model is not reached",
  async () => {
    await withEnvironment(on, async () => {
      const { handler, read, consumed } = fake({ consented: false });

      const response = await handler(photoRequest(goodImage));

      assertEquals(await response.json(), { kind: "notice", notice: { code: "consent_needed" } });
      assertEquals([read, consumed], [[], []]);
    });
  },
);

Deno.test("a person at the daily limit gets day_limit and the model is not reached", async () => {
  await withEnvironment(on, async () => {
    const { handler, read } = fake({ turnsLeft: 0 });

    const body = await (await handler(photoRequest(goodImage))).json();

    assertEquals(body.kind, "notice");
    assertEquals(body.notice.code, "day_limit");
    assertEquals(read, []);
  });
});

Deno.test(
  "a photo that passes takes one turn, and the reader gets the stripped image and a fresh id",
  async () => {
    await withEnvironment(on, async () => {
      const result: PhotoReadResult = { kind: "unclear" };
      const { handler, consumed, read } = fake({ result });

      const response = await handler(photoRequest(base64Of(jpegOf({ withExif: true }))));

      assertEquals(await response.json(), result);
      assertEquals(consumed, [15]);
      assertEquals(read.length, 1);
      assertEquals(read[0]?.image, goodImage);
      assertEquals(read[0]?.userId, userId);
      assert(uuidPattern.test(read[0]?.turnId ?? ""));
    });
  },
);

Deno.test("two photos get two different turn ids", async () => {
  await withEnvironment(on, async () => {
    const { handler, read } = fake();

    await handler(photoRequest(goodImage));
    await handler(photoRequest(goodImage));

    assertEquals(read.length, 2);
    assert(read[0]?.turnId !== read[1]?.turnId);
  });
});

Deno.test(
  "the log line holds the route, the user, the result kind and the milliseconds, never the photo",
  async () => {
    const marker = newMarker();
    const photo = base64Of(jpegHoldingMarker(marker));
    const spy = spyOnConsole();
    try {
      await withEnvironment(on, async () => {
        const { handler } = fake({ result: { kind: "failed" } });

        await handler(photoRequest(photo));
      });

      assertEquals(spy.lines.length, 1);
      const [line = ""] = spy.lines;
      assertStringIncludes(line, "route=photo");
      assertStringIncludes(line, `user=${userId}`);
      assertStringIncludes(line, "gate=failed");
      assertFalse(line.includes(marker));
      assertFalse(line.includes(photo));
    } finally {
      spy.restore();
    }
  },
);
