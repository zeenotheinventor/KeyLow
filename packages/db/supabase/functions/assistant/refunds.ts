// Gives a photo read its turn back when the server's side failed (ADR 0006, Amendment 10, ADR 0003, Amendment 30).
//
// Things to know when changing this file:
// - `refund_rate_limit()` is not idempotent and knows nothing of who the bucket belongs to. So there is one
//   refund call per turn and it is never retried, and the bucket is built from the verified user id here, never
//   from the request.
// - The order is fixed: the result kind, a turn was taken, the request was not aborted, the bound, the refund.
//   The bound is spent with `consume_rate_limit()`, which counts a refused hit too. That is fine.
// - Best effort. Nothing here throws. A failed call is reported with the action and a code only, because a
//   database message can quote a row.
import { dailyWindowSeconds, photoRefundsPerDay, turnBucketOf } from "./gates.ts";

import type { PhotoReadResult } from "../_shared/core.ts";
import type { Database } from "../_shared/core/database.types.ts";
import type { ReportError } from "../_shared/report.ts";
import type { AccessStore } from "./gates.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

export type RefundStore = {
  // Counts one hit on the person's refunds bucket. True while it is within the bound.
  spendRefundBound(userId: string): Promise<boolean>;
  // Takes one hit off the day's row that held the turn, which is the day of `takenAt`.
  giveTurnBack(userId: string, takenAt: Date): Promise<void>;
};

// A failed call, with the code and no database message.
export class RefundCallFailed extends Error {
  readonly code: string;

  constructor(code: string | number) {
    super("assistant refund call failed");
    this.code = String(code);
  }
}

// The two outcomes where the person did nothing wrong and got nothing for the turn.
export function givesTurnBack(result: PhotoReadResult): boolean {
  return result.kind === "timed_out" || result.kind === "failed";
}

// Wraps the access store so the photo route learns whether a turn was taken and when. The time is read once,
// right after the turn is consumed and allowed, so it is the day the turn was spent on whenever the refund is
// made. The unlimited plan never consumes, so it never has a time. Chat does not use this wrapper.
export function trackTurnTaken(
  store: AccessStore,
  now: () => Date,
): { store: AccessStore; takenAt(): Date | null } {
  let takenAt: Date | null = null;
  return {
    store: {
      ...store,
      async consumeTurn(userId, dailyTurns) {
        const allowed = await store.consumeTurn(userId, dailyTurns);
        if (allowed) {
          takenAt = now();
        }
        return allowed;
      },
    },
    takenAt: () => takenAt,
  };
}

type RefundInput = {
  result: PhotoReadResult;
  userId: string;
  // When the turn was taken, or null when none was (the unlimited plan).
  takenAt: Date | null;
  aborted: boolean;
  store: RefundStore;
  report: ReportError;
};

export async function refundTurnIfDue(input: RefundInput): Promise<void> {
  const { result, userId, takenAt, aborted, store, report } = input;
  if (!givesTurnBack(result) || takenAt === null || aborted) {
    return;
  }
  let action = "spend the bound";
  try {
    if (!(await store.spendRefundBound(userId))) {
      return;
    }
    action = "give the turn back";
    await store.giveTurnBack(userId, takenAt);
  } catch (caught) {
    const code = caught instanceof RefundCallFailed ? caught.code : "unknown";
    report("assistant", "internal_error", new Error(`assistant refund ${action} failed ${code}`));
  }
}

export function createRefundStore(client: SupabaseClient<Database>): RefundStore {
  return {
    async spendRefundBound(userId) {
      const { data, error, status } = await client
        .rpc("consume_rate_limit", {
          p_bucket: `assistant:refunds:${userId}`,
          p_max: photoRefundsPerDay,
          p_window_seconds: dailyWindowSeconds,
        })
        .single();
      if (error !== null) {
        throw new RefundCallFailed(error.code || status || "unknown");
      }
      return data.allowed;
    },

    async giveTurnBack(userId, takenAt) {
      const { error, status } = await client.rpc("refund_rate_limit", {
        p_bucket: turnBucketOf(userId),
        p_window_seconds: dailyWindowSeconds,
        p_taken_at: takenAt.toISOString(),
      });
      if (error !== null) {
        // A transport failure has no PostgREST code, so the HTTP status stands in, as in gates.ts.
        throw new RefundCallFailed(error.code || status || "unknown");
      }
    },
  };
}
