import { KeyLowProvider, keys } from "@keylow/api-client";
import { TERMS_VERSION } from "@keylow/core/copy";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { hashKey, onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react-native";

import { DiaryScreen } from "../components/DiaryScreen";
import { PersistedDiaryCache } from "../components/PersistedDiaryCache";
import { ToastProvider } from "../components/ui";
import { DIARY_CACHE_BUSTER, createQueryClient, parseStoredCache } from "../lib/diaryCache";
import {
  createDiaryQueryClient,
  diaryBackend,
  diaryClient,
  requestsTo,
  resetDiaryBackend,
  sampleDay,
  SIGNED_IN_USER_ID,
  signInDiaryClient,
} from "./support/diaryBackend";
import { secureStoreItems } from "./support/diaryCacheStoresFake";
import { resetRouterMock } from "./support/expoRouterMock";
import { sampleAnswers } from "./support/keptGoalAnswersStore";
import { compileKitStyles } from "./support/kitStyles";
import { registerAppStyles } from "./support/nativeWindStyles";
import { DIARY_CACHE_MAX_AGE_MS, DIARY_CACHE_STORAGE_KEY } from "../lib/diaryCache/constants";
import { createDiaryCacheStorage } from "../lib/diaryCache/createDiaryCacheStorage";
import { goalDraftStorageKey, keepGoalAnswers, takeKeptGoalAnswers } from "../lib/goalDraftKept";
import { ThemeProvider } from "../lib/theme";

import type { QueryClient } from "@tanstack/react-query";
import type { PersistedClient } from "@tanstack/react-query-persist-client";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: jest.requireActual<object>(
    "@react-native-async-storage/async-storage/jest/async-storage-mock",
  ),
}));
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<{ secureStoreFake: unknown }>("./support/diaryCacheStoresFake")
      .secureStoreFake,
);
jest.mock(
  "expo-crypto",
  () => jest.requireActual<{ cryptoFake: unknown }>("./support/diaryCacheStoresFake").cryptoFake,
);

// What the app stores is ciphertext, so a test reads and writes the cache through the same storage the app uses.
const storedCache = createDiaryCacheStorage();
jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("./support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
// 11:20 in London on Thursday 15 October 2026.
jest.mock("../lib/useNow", () => {
  const mockNow = new Date("2026-10-15T10:20:00Z");

  return { useNow: () => mockNow };
});

const TODAY = "2026-10-15";
const ALL_TABLES = ["profiles", "food_log_entries", "day_logs", "day_totals"];
const SLOW_CONNECTION_MS = 1200;

let queryClient: QueryClient;

// Whose session the client holds, which is where the app reads it from the phone's storage.
const readSignedInUserId = async () =>
  (await diaryClient.auth.getSession()).data.session?.user.id ?? null;

async function renderDiary(
  client: QueryClient = createDiaryQueryClient(),
  readStoredUserId: () => Promise<string | null> = readSignedInUserId,
) {
  queryClient = client;
  await render(
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={diaryClient} queryClient={queryClient}>
        <PersistedDiaryCache readStoredUserId={readStoredUserId}>
          <ToastProvider>
            <DiaryScreen />
          </ToastProvider>
        </PersistedDiaryCache>
      </KeyLowProvider>
    </ThemeProvider>,
  );
}

async function readStoredCache(): Promise<PersistedClient | null> {
  const text = await storedCache.getItem(DIARY_CACHE_STORAGE_KEY);

  return text === null ? null : parseStoredCache(text);
}

async function storedQueryHashes(): Promise<string[]> {
  const stored = await readStoredCache();

  return stored?.clientState.queries.map(({ queryHash }) => queryHash) ?? [];
}

async function waitForStoredCacheOfTheDiary() {
  await waitFor(async () => {
    const hashes = await storedQueryHashes();
    for (const queryKey of [
      keys.diary.day(TODAY),
      keys.profiles.targets,
      keys.profiles.termsAcceptance,
      keys.profiles.timeZone,
    ]) {
      expect(hashes).toContain(hashKey(queryKey));
    }
  });
}

// The library saves at most once a second, and a save asked for while one is waiting runs when its turn comes.
const SAVE_INTERVAL_MS = 1000;

// Lets every save that is waiting for its turn run. The clock is fake in these tests, so this is no sleep.
async function letWaitingSavesRun() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(SAVE_INTERVAL_MS * 2);
  });
}

/**
 * Looks at today's diary with a connection, until the cache is stored, then closes the app.
 *
 * A save can still be waiting for its turn when the app closes, and it would land later and overwrite what a
 * test then does to the stored cache. So a last change is made to make sure one is waiting, and it is let run.
 */
async function storeTheDiaryAndCloseTheApp() {
  await renderDiary();
  await screen.findByRole("button", { name: /^Porridge oats/ });
  await waitForStoredCacheOfTheDiary();
  await act(() => {
    void queryClient.invalidateQueries({ queryKey: keys.diary.all, refetchType: "none" });
  });
  await cleanup();
  await letWaitingSavesRun();
  queryClient.clear();
}

async function changeStoredCache(change: (stored: PersistedClient) => PersistedClient) {
  const stored = await readStoredCache();
  if (stored === null) {
    throw new Error("Nothing is stored");
  }
  await storedCache.setItem(DIARY_CACHE_STORAGE_KEY, JSON.stringify(change(stored)));
}

function networkAnswersNothing() {
  for (const table of ALL_TABLES) {
    diaryBackend.hungTables.add(table);
  }
}

/** The server refusing a token that was revoked, so a read after the sign out finds nothing. */
function networkRefusesEverything() {
  for (const table of ALL_TABLES) {
    diaryBackend.failingTables.add(table);
  }
}

const porridge = () => screen.queryByRole("button", { name: /^Porridge oats/ });

describe("the persisted diary cache", () => {
  let kitStyles: string;
  let isClockFake = true;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/DiaryScreen"]);
  });

  // The library saves at most once a second, and the save of a test that ends while another waits for its turn
  // would land in the next test and write over what that test stored. So the clock is fake, and each test lets the
  // saves that are waiting run before it ends.
  beforeEach(async () => {
    isClockFake = true;
    jest.useFakeTimers();
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetDiaryBackend();
    diaryBackend.entries = sampleDay();
    await AsyncStorage.clear();
    secureStoreItems.clear();
    await signInDiaryClient();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
    await act(() => {
      onlineManager.setOnline(true);
    });
    if (isClockFake) {
      await letWaitingSavesRun();
    }
    queryClient.clear();
    jest.useRealTimers();
  });

  describe("a cold start with a stored cache", () => {
    it("should show today's entries before the network has answered anything", async () => {
      await storeTheDiaryAndCloseTheApp();
      networkAnswersNothing();

      await renderDiary();

      expect(await screen.findByRole("button", { name: /^Porridge oats/ })).toBeOnTheScreen();
      await waitFor(() => {
        expect(requestsTo("food_log_entries")).toBeGreaterThan(0);
      });
    });

    it("should show today's entries with no connection at all, and ask the network for nothing", async () => {
      await storeTheDiaryAndCloseTheApp();
      await act(() => {
        onlineManager.setOnline(false);
      });
      diaryBackend.requests = [];

      await renderDiary();

      expect(await screen.findByRole("button", { name: /^Porridge oats/ })).toBeOnTheScreen();
      expect(screen.getByRole("status", { name: /You're offline/ })).toBeOnTheScreen();
      expect(diaryBackend.requests).toEqual([]);
    });

    it.each([
      ["another version of the app", `${DIARY_CACHE_BUSTER}-older`],
      ["an app that stamped none", ""],
    ])("should not read a cache that %s stored", async (_name, buster) => {
      await storeTheDiaryAndCloseTheApp();
      await changeStoredCache((stored) => ({ ...stored, buster }));
      networkAnswersNothing();

      await renderDiary();

      await waitFor(() => {
        expect(requestsTo("profiles")).toBeGreaterThan(0);
      });
      expect(porridge()).not.toBeOnTheScreen();
      expect(await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY)).toBeNull();
    });

    it("should still read a cache that was stored six days ago", async () => {
      await storeTheDiaryAndCloseTheApp();
      await changeStoredCache((stored) => ({
        ...stored,
        timestamp: Date.now() - 6 * 24 * 60 * 60 * 1000,
      }));
      networkAnswersNothing();

      await renderDiary();

      expect(await screen.findByRole("button", { name: /^Porridge oats/ })).toBeOnTheScreen();
    });

    it("should not read a cache that was stored more than a week ago", async () => {
      await storeTheDiaryAndCloseTheApp();
      await changeStoredCache((stored) => ({
        ...stored,
        timestamp: Date.now() - DIARY_CACHE_MAX_AGE_MS - 1000,
      }));
      networkAnswersNothing();

      await renderDiary();

      await waitFor(() => {
        expect(requestsTo("profiles")).toBeGreaterThan(0);
      });
      expect(porridge()).not.toBeOnTheScreen();
    });

    it("should start from the network, and log none of the damaged cache, when it cannot be read", async () => {
      await storedCache.setItem(DIARY_CACHE_STORAGE_KEY, '{"buster": "Porridge oats 187 kcal');
      const errors = jest.spyOn(console, "error").mockImplementation(() => undefined);
      const warnings = jest.spyOn(console, "warn").mockImplementation(() => undefined);

      await renderDiary();

      expect(await screen.findByRole("button", { name: /^Porridge oats/ })).toBeOnTheScreen();
      expect(JSON.stringify([...errors.mock.calls, ...warnings.mock.calls])).not.toContain(
        "Porridge",
      );
    });
  });

  describe("an account that has to accept the Terms", () => {
    it("should not read the stored cache into memory, nor show a word of it", async () => {
      await storeTheDiaryAndCloseTheApp();
      // The stored acceptance is for an older version of the Terms, as after an app update.
      await changeStoredCache((stored) => ({
        ...stored,
        clientState: {
          ...stored.clientState,
          queries: stored.clientState.queries.map((query) =>
            query.queryHash === hashKey(keys.profiles.termsAcceptance)
              ? {
                  ...query,
                  state: {
                    ...query.state,
                    data: {
                      terms_accepted_at: "2026-01-01T00:00:00+00:00",
                      terms_version: `${TERMS_VERSION}-older`,
                    },
                  },
                }
              : query,
          ),
        },
      }));
      networkAnswersNothing();

      await renderDiary();

      await waitFor(() => {
        expect(requestsTo("profiles")).toBeGreaterThan(0);
      });
      expect(queryClient.getQueryData(keys.diary.day(TODAY))).toBeUndefined();
      expect(queryClient.getQueryData(keys.profiles.targets)).toBeUndefined();
      expect(porridge()).not.toBeOnTheScreen();
      expect(await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY)).toBeNull();
    });
  });

  describe("what is stored", () => {
    it("should be the diary, the targets and the profile reads, and not a food search", async () => {
      const client = createDiaryQueryClient();
      client.setQueryData(keys.foods.search("oats"), [{ name: "Porridge oats" }]);
      await renderDiary(client);
      await screen.findByRole("button", { name: /^Porridge oats/ });

      await waitForStoredCacheOfTheDiary();

      const hashes = await storedQueryHashes();
      expect(hashes).not.toContain(hashKey(keys.foods.search("oats")));
      expect(hashes).toEqual(
        expect.arrayContaining([
          hashKey(keys.diary.week("2026-10-12")),
          hashKey(keys.diary.day(TODAY)),
        ]),
      );
    });
  });

  describe("signing out", () => {
    it("should remove the goal answers kept on the phone, whoever they were kept for, with their keys", async () => {
      const otherAccountId = "33333333-3333-4333-8333-333333333333";
      await keepGoalAnswers(SIGNED_IN_USER_ID, sampleAnswers);
      await keepGoalAnswers(otherAccountId, sampleAnswers);
      networkRefusesEverything();
      await renderDiary();

      await act(async () => {
        await diaryClient.auth.signOut();
      });

      // The sweep is a step of the store's queue, so a read queued behind it is answered when it is done. It is
      // a read for an account with nothing kept, so it removes nothing the assertions below look at.
      await takeKeptGoalAnswers("44444444-4444-4444-8444-444444444444");
      expect(await AsyncStorage.getItem(goalDraftStorageKey(SIGNED_IN_USER_ID))).toBeNull();
      expect(await AsyncStorage.getItem(goalDraftStorageKey(otherAccountId))).toBeNull();
      expect(secureStoreItems.has(goalDraftStorageKey(SIGNED_IN_USER_ID))).toBe(false);
      expect(secureStoreItems.has(goalDraftStorageKey(otherAccountId))).toBe(false);
    });

    it("should empty the stored cache and the one in memory, and leave them empty", async () => {
      // This test waits out the real save interval itself, so it needs the real clock and leaves no save waiting.
      isClockFake = false;
      jest.useRealTimers();
      await renderDiary();
      await screen.findByRole("button", { name: /^Porridge oats/ });
      await waitForStoredCacheOfTheDiary();
      networkRefusesEverything();

      await act(async () => {
        await diaryClient.auth.signOut();
      });

      await waitFor(async () => {
        expect(await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY)).toBeNull();
      });
      expect(queryClient.getQueryData(keys.diary.day(TODAY))).toBeUndefined();
      // A save that was already waiting for its turn must not bring the cache back.
      await new Promise((resolve) => setTimeout(resolve, SLOW_CONNECTION_MS));
      expect(await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY)).toBeNull();
    });

    it("should leave nothing in memory when the sign out comes before the stored cache has been read", async () => {
      await storeTheDiaryAndCloseTheApp();
      // The ciphertext as it is stored, which the slowed read hands to the storage to decrypt.
      const stored = await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY);
      // The sign out removes the key with the ciphertext, so the slowed read gets the key back, as a read
      // that began before the sign out would have had it. The stale cache then decrypts, and only the
      // reset after the read keeps it out of memory.
      const storedKey = secureStoreItems.get(DIARY_CACHE_STORAGE_KEY) ?? "";
      expect(storedKey).not.toBe("");
      let finishReading: () => void = () => undefined;
      const slowRead = new Promise<void>((resolve) => {
        finishReading = resolve;
      });
      jest.mocked(AsyncStorage.getItem).mockImplementationOnce(async () => {
        await slowRead;
        return stored;
      });
      networkAnswersNothing();
      // The account is read from the phone's storage before the sign out has taken the session out of it, so
      // the stored cache passes the owner check and only the reset after the read keeps it out of memory.
      await renderDiary(createDiaryQueryClient(), () => Promise.resolve(SIGNED_IN_USER_ID));

      await act(async () => {
        await diaryClient.auth.signOut();
      });
      await act(async () => {
        secureStoreItems.set(DIARY_CACHE_STORAGE_KEY, storedKey);
        finishReading();
        await slowRead;
      });

      await waitFor(() => {
        expect(queryClient.getQueryData(keys.diary.day(TODAY))).toBeUndefined();
      });
      expect(await AsyncStorage.getItem(DIARY_CACHE_STORAGE_KEY)).toBeNull();
    });
  });
});

describe("the query client of the phone", () => {
  it("should hold the stored queries in memory for as long as they may be stored, and others for the default", () => {
    const phoneClient = createQueryClient();

    expect(phoneClient.getQueryDefaults(keys.diary.day(TODAY)).gcTime).toBe(DIARY_CACHE_MAX_AGE_MS);
    expect(phoneClient.getQueryDefaults(keys.profiles.targets).gcTime).toBe(DIARY_CACHE_MAX_AGE_MS);
    expect(phoneClient.getQueryDefaults(keys.foods.search("oats")).gcTime).toBeUndefined();
  });
});
