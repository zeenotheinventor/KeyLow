import { assert, assertEquals, assertFalse } from "@std/assert";

import {
  RefundCallFailed,
  createRefundStore,
  givesTurnBack,
  refundTurnIfDue,
  trackTurnTaken,
} from "./refunds.ts";

import type { PhotoReadResult } from "../_shared/core.ts";
import type { Database } from "../_shared/core/database.types.ts";
import type { AccessStore } from "./gates.ts";
import type { RefundStore } from "./refunds.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

const userId = "00000000-0000-4000-8000-0000000000a1";
const takenAt = new Date("2026-12-08T23:59:58.000Z");

const failed: PhotoReadResult = { kind: "failed" };

type Call = { name: string; args: unknown[] };

function fakeRefunds(options: { boundAllowed?: boolean; failAt?: "bound" | "refund" } = {}) {
  const { boundAllowed = true, failAt } = options;
  const calls: Call[] = [];
  const store: RefundStore = {
    spendRefundBound: (...args) => {
      calls.push({ name: "bound", args });
      return failAt === "bound"
        ? Promise.reject(new Error(`database said row ${userId} is bad`))
        : Promise.resolve(boundAllowed);
    },
    giveTurnBack: (...args) => {
      calls.push({ name: "refund", args });
      return failAt === "refund"
        ? Promise.reject(new RefundCallFailed("XX000"))
        : Promise.resolve();
    },
  };
  return { store, calls };
}

type Report = { functionName: string; code: string; caught: unknown };

function run(
  result: PhotoReadResult,
  overrides: Partial<{
    takenAt: Date | null;
    aborted: boolean;
    refunds: ReturnType<typeof fakeRefunds>;
  }> = {},
) {
  const refunds = overrides.refunds ?? fakeRefunds();
  const reports: Report[] = [];
  const done = refundTurnIfDue({
    result,
    userId,
    takenAt: overrides.takenAt === undefined ? takenAt : overrides.takenAt,
    aborted: overrides.aborted ?? false,
    store: refunds.store,
    report: (functionName, code, caught) => reports.push({ functionName, code, caught }),
  });
  return { done, refunds, reports };
}

Deno.test("only timed_out and failed are given back", () => {
  const given: PhotoReadResult[] = [{ kind: "timed_out" }, failed];
  const kept: PhotoReadResult[] = [
    { kind: "foods", items: [] },
    { kind: "no_food" },
    { kind: "unclear" },
    { kind: "refused" },
    { kind: "photo_off" },
    { kind: "too_large" },
    { kind: "not_a_photo" },
    { kind: "notice", notice: { code: "day_limit", resetsAt: "2026-12-09T00:00:00Z" } },
    { kind: "notice", notice: { code: "resting", resumesOn: "2027-01-01" } },
  ];
  for (const result of given) {
    assert(givesTurnBack(result), result.kind);
  }
  for (const result of kept) {
    assertFalse(givesTurnBack(result), result.kind);
  }
});

Deno.test(
  "a failed read spends the bound, then gives the turn back once at the time it was taken",
  async () => {
    const given: PhotoReadResult[] = [failed, { kind: "timed_out" }];
    for (const result of given) {
      const { done, refunds } = run(result);

      await done;

      assertEquals(refunds.calls, [
        { name: "bound", args: [userId] },
        { name: "refund", args: [userId, takenAt] },
      ]);
    }
  },
);

Deno.test("every other result makes no call", async () => {
  const kept: PhotoReadResult[] = [
    { kind: "foods", items: [] },
    { kind: "no_food" },
    { kind: "unclear" },
    { kind: "refused" },
    { kind: "notice", notice: { code: "resting", resumesOn: "2027-01-01" } },
  ];
  for (const result of kept) {
    const { done, refunds } = run(result);

    await done;

    assertEquals(refunds.calls, [], result.kind);
  }
});

Deno.test("a read with no turn taken (the unlimited plan) makes neither call", async () => {
  const { done, refunds } = run(failed, { takenAt: null });

  await done;

  assertEquals(refunds.calls, []);
});

Deno.test("an aborted request keeps its turn and spends nothing", async () => {
  const { done, refunds } = run(failed, { aborted: true });

  await done;

  assertEquals(refunds.calls, []);
});

Deno.test("a refused bound keeps the turn and makes no refund call", async () => {
  const { done, refunds } = run(failed, { refunds: fakeRefunds({ boundAllowed: false }) });

  await done;

  assertEquals(
    refunds.calls.map((call) => call.name),
    ["bound"],
  );
});

Deno.test(
  "a bound call that throws gives nothing back and reports the action and a code only",
  async () => {
    const { done, refunds, reports } = run(failed, { refunds: fakeRefunds({ failAt: "bound" }) });

    await done;

    assertEquals(
      refunds.calls.map((call) => call.name),
      ["bound"],
    );
    assertEquals(reports.length, 1);
    const [report] = reports;
    assertEquals([report?.functionName, report?.code], ["assistant", "internal_error"]);
    assert(report?.caught instanceof Error);
    assertEquals(report.caught.message, "assistant refund spend the bound failed unknown");
    assertFalse(report.caught.message.includes(userId));
    assertFalse(report.caught.message.includes("database said"));
  },
);

Deno.test(
  "a refund call that throws is not retried and reports the action and a code only",
  async () => {
    const { done, refunds, reports } = run(failed, { refunds: fakeRefunds({ failAt: "refund" }) });

    await done;

    assertEquals(
      refunds.calls.map((call) => call.name),
      ["bound", "refund"],
    );
    assertEquals(reports.length, 1);
    const [report] = reports;
    assert(report?.caught instanceof Error);
    assertEquals(report.caught.message, "assistant refund give the turn back failed XX000");
  },
);

// The turn's time is read once, right after the turn is consumed, whatever the clock says later.
Deno.test("trackTurnTaken records the clock right after an allowed turn is consumed", async () => {
  const clock = [new Date("2026-12-08T23:59:58Z"), new Date("2026-12-09T00:00:30Z")];
  let reads = 0;
  const inner: AccessStore = unusedAccess({ consumeTurn: () => Promise.resolve(true) });
  const tracked = trackTurnTaken(inner, () => clock[Math.min(reads++, 1)] ?? new Date(0));

  assertEquals(tracked.takenAt(), null);
  assertEquals(await tracked.store.consumeTurn(userId, 15), true);

  assertEquals(tracked.takenAt(), clock[0]);
  assertEquals(tracked.takenAt(), clock[0]);
  assertEquals(reads, 1);
});

Deno.test(
  "trackTurnTaken records nothing for a refused turn, and passes the answer through",
  async () => {
    const tracked = trackTurnTaken(
      unusedAccess({ consumeTurn: () => Promise.resolve(false) }),
      () => takenAt,
    );

    assertEquals(await tracked.store.consumeTurn(userId, 15), false);

    assertEquals(tracked.takenAt(), null);
  },
);

function unusedAccess(overrides: Partial<AccessStore>): AccessStore {
  const unused = () => Promise.reject(new Error("not used"));
  return {
    hasConsented: unused,
    hasEntitlement: unused,
    dailyTurns: unused,
    consumeTurn: unused,
    turnsStartedSince: unused,
    spendThisMonth: unused,
    ...overrides,
  };
}

type RpcAnswer = {
  data: unknown;
  error: { message: string; code?: string } | null;
  status?: number;
};

function scriptedRpc(answer: RpcAnswer) {
  const calls: { name: string; args: unknown }[] = [];
  const rpc = (name: string, args: unknown) => {
    calls.push({ name, args });
    const result = Promise.resolve(answer);
    return Object.assign(result, { single: () => result });
  };
  // The fake answers only the two calls the refund store makes, so it stands in for the whole client type.
  const client = { rpc } as unknown as SupabaseClient<Database>;
  return { store: createRefundStore(client), calls };
}

Deno.test("the refund store spends the bound on the person's own refunds bucket", async () => {
  const { store, calls } = scriptedRpc({
    data: { allowed: true, retry_after_seconds: 0 },
    error: null,
  });

  assertEquals(await store.spendRefundBound(userId), true);

  assertEquals(calls, [
    {
      name: "consume_rate_limit",
      args: { p_bucket: `assistant:refunds:${userId}`, p_max: 5, p_window_seconds: 86_400 },
    },
  ]);
});

Deno.test(
  "the refund store gives the turn back on the person's own turns bucket at the time taken",
  async () => {
    const { store, calls } = scriptedRpc({ data: true, error: null });

    await store.giveTurnBack(userId, takenAt);

    assertEquals(calls, [
      {
        name: "refund_rate_limit",
        args: {
          p_bucket: `assistant:turns:${userId}`,
          p_window_seconds: 86_400,
          p_taken_at: "2026-12-08T23:59:58.000Z",
        },
      },
    ]);
  },
);

Deno.test("a failed call throws the code and never the database message", async () => {
  const { store } = scriptedRpc({
    data: null,
    error: { message: `row for ${userId} broke`, code: "XX000" },
  });

  for (const call of [
    () => store.spendRefundBound(userId),
    () => store.giveTurnBack(userId, takenAt),
  ]) {
    try {
      await call();
      assert(false, "expected a throw");
    } catch (caught) {
      assert(caught instanceof RefundCallFailed);
      assertEquals(caught.code, "XX000");
      assertFalse(caught.message.includes(userId));
      assertFalse(caught.message.includes("broke"));
    }
  }
});

Deno.test(
  "a failed call with no code falls back to the status, then to unknown, and never the message",
  async () => {
    const cases: [number | undefined, string][] = [
      [502, "502"],
      [0, "unknown"],
      [undefined, "unknown"],
    ];
    for (const [status, expected] of cases) {
      const { store } = scriptedRpc({
        data: null,
        error: { message: `row for ${userId} broke`, code: "" },
        ...(status === undefined ? {} : { status }),
      });
      for (const call of [
        () => store.spendRefundBound(userId),
        () => store.giveTurnBack(userId, takenAt),
      ]) {
        try {
          await call();
          assert(false, "expected a throw");
        } catch (caught) {
          assert(caught instanceof RefundCallFailed);
          assertEquals(caught.code, expected);
          assertFalse(caught.message.includes("broke"));
        }
      }
    }
  },
);
