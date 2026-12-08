import { assert, assertEquals, assertFalse, assertStringIncludes } from "@std/assert";

import {
  base64Of,
  jpegHoldingMarker,
  jpegOf,
  newMarker,
} from "../_shared/assistant/photoTesting.ts";
import { spyOnConsole } from "../_shared/assistant/testing.ts";
import { error } from "../_shared/http.ts";
import { createPhotoReader } from "../_shared/assistant/photoRead.ts";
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
  // A number is the daily limit, null is the unlimited plan.
  dailyTurns?: number | null;
  spendThisMonth?: number;
  boundAllowed?: boolean;
  refundFailsWith?: "bound" | "refund";
  // Replaces the fake reader, to run the real one against the request.
  readerFor?: (request: Request) => ReturnType<AssistantDependencies["readPhotoWith"]>;
};

function fake(options: Options = {}) {
  const {
    consented = true,
    turnsLeft = 15,
    result = { kind: "no_food" },
    dailyTurns = 15,
    spendThisMonth = 0,
    boundAllowed = true,
  } = options;
  const calls: string[] = [];
  const refundCalls: { name: string; args: unknown[] }[] = [];
  const reports: { code: string; caught: unknown }[] = [];
  // Each read of the clock is one second later, so the time of a turn says which read it came from.
  let clockReads = 0;
  const tick = () => new Date(Date.UTC(2026, 11, 7, 10, 0, clockReads++));
  const consumed: number[] = [];
  const read: { turnId: string; image: string; userId: string; signal: AbortSignal }[] = [];
  const access: AccessStore = {
    hasConsented: () => {
      calls.push("consent");
      return Promise.resolve(consented);
    },
    hasEntitlement: () => Promise.resolve(true),
    dailyTurns: () => Promise.resolve(dailyTurns),
    consumeTurn: (_user, limit) => {
      consumed.push(limit);
      return Promise.resolve(consumed.length <= turnsLeft);
    },
    turnsStartedSince: () => Promise.resolve(0),
    spendThisMonth: () => Promise.resolve(spendThisMonth),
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
    readPhotoWith: (request, forUser) => {
      if (options.readerFor !== undefined) {
        return options.readerFor(request);
      }
      return (input) => {
        read.push({ ...input, userId: forUser });
        return Promise.resolve(result);
      };
    },
    refunds: {
      spendRefundBound: (...args) => {
        refundCalls.push({ name: "bound", args });
        return options.refundFailsWith === "bound"
          ? Promise.reject(new Error(`the database said ${userId}`))
          : Promise.resolve(boundAllowed);
      },
      giveTurnBack: (...args) => {
        refundCalls.push({ name: "refund", args });
        return options.refundFailsWith === "refund"
          ? Promise.reject(new Error(`the database said ${userId}`))
          : Promise.resolve();
      },
    },
    runInBackground: () => {},
    now: tick,
    report: (_functionName, code, caught) => reports.push({ code, caught }),
  };
  return {
    handler: createAssistantHandler(dependencies),
    calls,
    consumed,
    read,
    refundCalls,
    reports,
    clockReads: () => clockReads,
  };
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

const refundRequest = (signal?: AbortSignal) =>
  new Request("http://localhost/functions/v1/assistant/photo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image: goodImage }),
    ...(signal === undefined ? {} : { signal }),
  });

Deno.test(
  "a failed or timed out read gives its turn back once, at the time the turn was taken, on the person's own bucket",
  async () => {
    await withEnvironment(on, async () => {
      for (const result of [{ kind: "failed" }, { kind: "timed_out" }] as const) {
        const { handler, refundCalls, clockReads } = fake({ result });

        const response = await handler(refundRequest());

        assertEquals(await response.json(), result);
        // The route reads the clock for the access check and again right after the turn is consumed.
        assertEquals(clockReads(), 2);
        assertEquals(refundCalls, [
          { name: "bound", args: [userId] },
          { name: "refund", args: [userId, new Date("2026-12-07T10:00:01Z")] },
        ]);
      }
    });
  },
);

Deno.test("every other result keeps its turn and makes no refund call", async () => {
  await withEnvironment(on, async () => {
    const kept: PhotoReadResult[] = [
      { kind: "foods", items: [] },
      { kind: "no_food" },
      { kind: "unclear" },
      { kind: "refused" },
    ];
    for (const result of kept) {
      const { handler, refundCalls } = fake({ result });

      await handler(refundRequest());

      assertEquals(refundCalls, [], result.kind);
    }
  });
});

Deno.test(
  "a request stopped before the read, by any notice, keeps its turn and makes no refund call",
  async () => {
    await withEnvironment(on, async () => {
      const resting = fake({ spendThisMonth: 20_000_000 });
      const dayLimit = fake({ turnsLeft: 0 });
      const unconsented = fake({ consented: false });

      for (const { handler, refundCalls, read } of [resting, dayLimit, unconsented]) {
        const body = await (await handler(refundRequest())).json();

        assertEquals(body.kind, "notice");
        assertEquals([refundCalls, read], [[], []]);
      }
    });
  },
);

Deno.test(
  "the unlimited plan has no turn taken, so nothing is given back and the bound is not spent",
  async () => {
    await withEnvironment(on, async () => {
      const { handler, consumed, refundCalls } = fake({
        dailyTurns: null,
        result: { kind: "failed" },
      });

      const response = await handler(refundRequest());

      assertEquals(await response.json(), { kind: "failed" });
      assertEquals([consumed, refundCalls], [[], []]);
    });
  },
);

Deno.test("an aborted request keeps its turn and spends nothing", async () => {
  await withEnvironment(on, async () => {
    const controller = new AbortController();
    const { handler, refundCalls } = fake({ result: { kind: "failed" } });
    controller.abort();

    await handler(refundRequest(controller.signal));

    assertEquals(refundCalls, []);
  });
});

Deno.test("a refused bound keeps the turn and gives the result unchanged", async () => {
  await withEnvironment(on, async () => {
    const { handler, refundCalls } = fake({ result: { kind: "failed" }, boundAllowed: false });

    const response = await handler(refundRequest());

    assertEquals(await response.json(), { kind: "failed" });
    assertEquals(
      refundCalls.map((call) => call.name),
      ["bound"],
    );
  });
});

Deno.test(
  "a bound call or a refund call that throws leaves the result unchanged and reports no user and no message",
  async () => {
    await withEnvironment(on, async () => {
      for (const refundFailsWith of ["bound", "refund"] as const) {
        const { handler, reports } = fake({ result: { kind: "timed_out" }, refundFailsWith });

        const response = await handler(refundRequest());

        assertEquals(response.status, 200);
        assertEquals(await response.json(), { kind: "timed_out" });
        assertEquals(reports.length, 1);
        const [report] = reports;
        assertEquals(report?.code, "internal_error");
        assert(report?.caught instanceof Error);
        assertFalse(report.caught.message.includes(userId));
        assertFalse(report.caught.message.includes("the database said"));
      }
    });
  },
);

Deno.test("a refund adds nothing to the log line", async () => {
  const spy = spyOnConsole();
  try {
    await withEnvironment(on, async () => {
      const { handler } = fake({ result: { kind: "failed" } });

      await handler(refundRequest());
    });

    assertEquals(spy.lines.length, 1);
    const [line = ""] = spy.lines;
    assertFalse(line.includes("refund"));
  } finally {
    spy.restore();
  }
});

Deno.test(
  "the reader is handed the request's abort signal and nothing else of the request",
  async () => {
    await withEnvironment(on, async () => {
      const phone = new AbortController();
      const { handler, read } = fake();

      await handler(refundRequest(phone.signal));

      assertEquals(read.length, 1);
      const [handed] = read;
      assertEquals(Object.keys(handed ?? {}).sort(), ["image", "signal", "turnId", "userId"]);
      phone.abort();
      assert(handed?.signal.aborted);
    });
  },
);

Deno.test(
  "a read the phone cancelled is stopped, keeps its turn, spends no bound hit and reports nothing",
  async () => {
    await withEnvironment(on, async () => {
      const phone = new AbortController();
      const model: string[] = [];
      const { handler, consumed, refundCalls, reports } = fake({
        // The real reader, whose image call fires the cancel and comes back as the failure a stopped call is.
        readerFor: () => (input) =>
          createPhotoReader({
            readEnv: () => undefined,
            generate: () => {
              model.push("image");
              phone.abort();
              return Promise.resolve({ ok: false, code: "generation_failed" });
            },
            pickFoods: () => Promise.reject(new Error("a stopped read does not pick")),
            candidatesOf: () => Promise.reject(new Error("a stopped read does not search")),
            readFood: () => Promise.reject(new Error("a stopped read reads no food")),
            report: (_function, code, caught) => reports.push({ code, caught }),
            deadlineMilliseconds: 5_000,
          })({ ...input, userId }),
      });
      const spy = spyOnConsole();
      try {
        const response = await handler(refundRequest(phone.signal));

        assertEquals(await response.json(), { kind: "failed" });
        assertEquals(model, ["image"]);
        // One turn was taken, and nothing came back and no bound hit was spent.
        assertEquals(consumed, [15]);
        assertEquals(refundCalls, []);
        assertEquals(reports, []);
        assertEquals(spy.lines.filter((line) => line.includes("photo read stopped")).length, 1);
      } finally {
        spy.restore();
      }
    });
  },
);
