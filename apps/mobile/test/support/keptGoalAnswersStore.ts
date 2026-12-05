import { FULL_GYM } from "@keylow/core/copy";

import type { GoalAnswers } from "@keylow/core/training";

/**
 * A stand-in for `LargeSecureStore` at its module boundary, for the tests of the goal answers kept on the
 * phone. It holds what is stored in memory, so a test can look at it, damage it, make it fail or hold a read
 * back. The answers below are the invented ones of the `goals.summary · offline` board.
 */
export const keptStoreControl = {
  items: new Map<string, string>(),
  failReads: false,
  failWrites: false,
  failRemovals: false,
  /** How long a write takes, so a test can show that a later removal still comes after it. */
  writeDelayInMilliseconds: 0,
  /** A read waits for this, when a test wants the layout to be seen while it waits. */
  readGate: undefined as Promise<void> | undefined,
  constructorOptions: [] as unknown[],
};

export function resetKeptStore(): void {
  keptStoreControl.items.clear();
  keptStoreControl.failReads = false;
  keptStoreControl.failWrites = false;
  keptStoreControl.failRemovals = false;
  keptStoreControl.writeDelayInMilliseconds = 0;
  keptStoreControl.readGate = undefined;
  keptStoreControl.constructorOptions.length = 0;
}

class LargeSecureStoreFake {
  constructor(options: unknown) {
    keptStoreControl.constructorOptions.push(options);
  }

  async getItem(key: string): Promise<string | null> {
    await keptStoreControl.readGate;
    if (keptStoreControl.failReads) {
      throw new Error("The store cannot be read");
    }
    return keptStoreControl.items.get(key) ?? null;
  }

  async setItem(key: string, value: string): Promise<void> {
    if (keptStoreControl.writeDelayInMilliseconds > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, keptStoreControl.writeDelayInMilliseconds),
      );
    }
    if (keptStoreControl.failWrites) {
      throw new Error("The store cannot be written");
    }
    keptStoreControl.items.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    await Promise.resolve();
    if (keptStoreControl.failRemovals) {
      throw new Error("The store cannot be emptied");
    }
    keptStoreControl.items.delete(key);
  }
}

export const largeSecureStoreModuleFake = { LargeSecureStore: LargeSecureStoreFake };

export const FIRST_ACCOUNT_ID = "11111111-1111-4111-8111-111111111111";
export const SECOND_ACCOUNT_ID = "22222222-2222-4222-8222-222222222222";

/** Six answers a person finishes the questions with, as the board draws them. */
export const sampleAnswers: GoalAnswers = {
  goal: "aesthetic",
  focus: ["v_taper", "glutes"],
  days_per_week: 3,
  session_minutes: 45,
  equipment: [...FULL_GYM.equipment],
  experience: "intermediate",
};

/** The same answers with another length of session, which is what a later change looks like. */
export const changedSampleAnswers: GoalAnswers = { ...sampleAnswers, session_minutes: 60 };
