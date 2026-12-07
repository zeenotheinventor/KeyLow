import {
  goalDraftStorageKey,
  keepGoalAnswers,
  removeAllKeptGoalAnswers,
  removeKeptGoalAnswers,
  takeKeptGoalAnswers,
} from "../lib/goalDraftKept";
import { secureStoreFake } from "./support/diaryCacheStoresFake";
import {
  changedSampleAnswers,
  FIRST_ACCOUNT_ID,
  keptStoreControl,
  resetKeptStore,
  sampleAnswers,
  SECOND_ACCOUNT_ID,
} from "./support/keptGoalAnswersStore";

jest.mock(
  "../lib/LargeSecureStore",
  () =>
    jest.requireActual<{ largeSecureStoreModuleFake: unknown }>("./support/keptGoalAnswersStore")
      .largeSecureStoreModuleFake,
);
jest.mock(
  "@react-native-async-storage/async-storage",
  () =>
    jest.requireActual<{ asyncStorageKeysModuleFake: unknown }>("./support/keptGoalAnswersStore")
      .asyncStorageKeysModuleFake,
);
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<{ secureStoreFake: unknown }>("./support/diaryCacheStoresFake")
      .secureStoreFake,
);

describe("the goal answers kept on the phone", () => {
  const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    jest.spyOn(console, method).mockImplementation(() => undefined),
  );

  beforeEach(() => {
    resetKeptStore();
    consoleSpies.forEach((spy) => {
      spy.mockClear();
    });
  });

  afterAll(() => {
    consoleSpies.forEach((spy) => {
      spy.mockRestore();
    });
  });

  it("should name the key after the account, so two accounts never share one", () => {
    expect(goalDraftStorageKey(FIRST_ACCOUNT_ID)).toContain(FIRST_ACCOUNT_ID);
    expect(goalDraftStorageKey(FIRST_ACCOUNT_ID)).not.toBe(goalDraftStorageKey(SECOND_ACCOUNT_ID));
  });

  it("should keep the key as it is written, because a phone holds copies under it", () => {
    expect(goalDraftStorageKey("11111111-1111-4111-8111-111111111111")).toBe(
      "goalDraft.kept.11111111-1111-4111-8111-111111111111",
    );
  });

  it("should keep the answers encrypted for this device only, as the diary cache is kept", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    expect(keptStoreControl.constructorOptions).toContainEqual({
      keychainAccessible: secureStoreFake.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    expect([...keptStoreControl.items.keys()]).toStrictEqual([
      goalDraftStorageKey(FIRST_ACCOUNT_ID),
    ]);
  });

  it("should give back the answers of the account that kept them", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual(sampleAnswers);
  });

  it("should replace the answers it holds when it is given others", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
    await keepGoalAnswers(FIRST_ACCOUNT_ID, changedSampleAnswers);

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual(
      changedSampleAnswers,
    );
  });

  it("should never give the answers of one account to another, and leave them where they are", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    await expect(takeKeptGoalAnswers(SECOND_ACCOUNT_ID)).resolves.toBeUndefined();
    expect(keptStoreControl.items.has(goalDraftStorageKey(FIRST_ACCOUNT_ID))).toBe(true);
  });

  it("should remove the answers as it gives them", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    await takeKeptGoalAnswers(FIRST_ACCOUNT_ID);

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should give the answers to one of two reads that start together", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    const reads = await Promise.all([
      takeKeptGoalAnswers(FIRST_ACCOUNT_ID),
      takeKeptGoalAnswers(FIRST_ACCOUNT_ID),
    ]);

    expect(reads.filter((answers) => answers !== undefined)).toHaveLength(1);
  });

  it("should remove the answers of the account it is told, and no other", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
    await keepGoalAnswers(SECOND_ACCOUNT_ID, sampleAnswers);

    await removeKeptGoalAnswers(FIRST_ACCOUNT_ID);

    expect([...keptStoreControl.items.keys()]).toStrictEqual([
      goalDraftStorageKey(SECOND_ACCOUNT_ID),
    ]);
  });

  it("should leave nothing when a removal comes straight after a write that is still running", async () => {
    keptStoreControl.writeDelayInMilliseconds = 10;

    await Promise.all([
      keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers),
      removeKeptGoalAnswers(FIRST_ACCOUNT_ID),
    ]);

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should treat text that is not JSON as nothing kept, and remove it", async () => {
    keptStoreControl.items.set(goalDraftStorageKey(FIRST_ACCOUNT_ID), "not json at all");

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toBeUndefined();
    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should treat JSON that is not a set of goal answers as nothing kept, and remove it", async () => {
    keptStoreControl.items.set(
      goalDraftStorageKey(FIRST_ACCOUNT_ID),
      JSON.stringify({ ...sampleAnswers, days_per_week: 9 }),
    );

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toBeUndefined();
    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should treat a store that cannot be read as nothing kept, without raising or logging", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
    keptStoreControl.failReads = true;

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toBeUndefined();
    consoleSpies.forEach((spy) => {
      expect(spy).not.toHaveBeenCalled();
    });
  });

  it("should still try to remove what a store that cannot be read holds", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
    keptStoreControl.failReads = true;

    await takeKeptGoalAnswers(FIRST_ACCOUNT_ID);

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should not raise or log when the store cannot be written or emptied", async () => {
    keptStoreControl.failWrites = true;
    keptStoreControl.failRemovals = true;

    await expect(keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers)).resolves.toBeUndefined();
    await expect(removeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toBeUndefined();
    consoleSpies.forEach((spy) => {
      expect(spy).not.toHaveBeenCalled();
    });
  });

  it("should still read after an earlier write failed", async () => {
    keptStoreControl.failWrites = true;
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
    keptStoreControl.failWrites = false;
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual(sampleAnswers);
  });

  describe("removing every account's answers", () => {
    it("should remove the answers kept for any account, and leave other keys alone", async () => {
      await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
      await keepGoalAnswers(SECOND_ACCOUNT_ID, changedSampleAnswers);
      keptStoreControl.items.set("goalDraft.other", "unrelated");
      keptStoreControl.items.set("theme.preference", "unrelated");

      await removeAllKeptGoalAnswers();

      expect([...keptStoreControl.items.keys()].sort()).toStrictEqual([
        "goalDraft.other",
        "theme.preference",
      ]);
    });

    it("should not raise or log when the keys cannot be listed", async () => {
      await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
      keptStoreControl.failListing = true;

      await expect(removeAllKeptGoalAnswers()).resolves.toBeUndefined();
      consoleSpies.forEach((spy) => {
        expect(spy).not.toHaveBeenCalled();
      });
    });

    it("should go on to the other accounts when one removal fails", async () => {
      await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);
      await keepGoalAnswers(SECOND_ACCOUNT_ID, sampleAnswers);
      keptStoreControl.failRemovals = true;

      await removeAllKeptGoalAnswers();

      expect(keptStoreControl.calls.filter((call) => call === "remove")).toHaveLength(2);
    });

    it("should come after a write that is still running", async () => {
      keptStoreControl.writeDelayInMilliseconds = 10;

      await Promise.all([
        keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers),
        removeAllKeptGoalAnswers(),
      ]);

      expect(keptStoreControl.items.size).toBe(0);
    });
  });
});
