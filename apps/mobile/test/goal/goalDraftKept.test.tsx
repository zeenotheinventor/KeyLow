import { GOAL_SCREEN } from "@keylow/core/copy";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react-native";

import GoalIndex from "../../app/goal";
import GoalLayout from "../../app/goal/_layout";
import { GoalDraftProvider, useGoalDraft } from "../../components/GoalQuestionnaire";
import { removeAccountDeviceData } from "../../lib/accountDeletion/removeAccountDeviceData";
import {
  goalDraftStorageKey,
  keepGoalAnswers,
  KEPT_ANSWERS_STEP_TIMEOUT_IN_MILLISECONDS,
  takeKeptGoalAnswers,
} from "../../lib/goalDraftKept";
import { goalQuestionPath, goalSummaryPath } from "../../lib/goalRoutes";
import { signOut } from "../../lib/signOut";
import { ThemeProvider } from "../../lib/theme";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import {
  changedSampleAnswers,
  FIRST_ACCOUNT_ID,
  keptStoreControl,
  resetKeptStore,
  sampleAnswers,
  SECOND_ACCOUNT_ID,
} from "../support/keptGoalAnswersStore";
import { mockSupabaseClient, resetSupabaseMock } from "../support/supabaseMock";
import {
  resetTrainingGoalsRead,
  storedGoalRow,
  trainingGoalsRead,
} from "../support/trainingGoalsRead";

import type { ReactNode } from "react";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
    removeItem: () => Promise.resolve(),
  },
}));
jest.mock(
  "../../lib/LargeSecureStore",
  () =>
    jest.requireActual<{ largeSecureStoreModuleFake: unknown }>("../support/keptGoalAnswersStore")
      .largeSecureStoreModuleFake,
);
jest.mock(
  "expo-secure-store",
  () =>
    jest.requireActual<{ secureStoreFake: unknown }>("../support/diaryCacheStoresFake")
      .secureStoreFake,
);
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("../../lib/useReadsEnabled", () => ({
  useReadsEnabled: jest.requireActual<{ useReadsEnabledMock: unknown }>(
    "../support/trainingGoalsRead",
  ).useReadsEnabledMock,
}));
jest.mock("@keylow/api-client", () => ({
  useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
    "../support/buildRoutineFromGoalFake",
  ).useBuildRoutineFromGoalMock,
  useTrainingGoals: jest.requireActual<{ useTrainingGoalsMock: unknown }>(
    "../support/trainingGoalsRead",
  ).useTrainingGoalsMock,
  useProfileTimeZone: () => ({ data: "Europe/London" }),
}));

let mockIsOnline = true;
jest.mock("../../lib/connectivity/useIsOnline", () => ({ useIsOnline: () => mockIsOnline }));

let mockStoredUserId: string | null = null;
jest.mock("../../lib/supabase", () => ({
  supabase: jest.requireActual<{ mockSupabaseClient: unknown }>("../support/supabaseMock")
    .mockSupabaseClient,
  readStoredUserId: () => Promise.resolve(mockStoredUserId),
  removeStoredSession: () => Promise.resolve(),
}));
jest.mock("../../lib/widgets/clearWidgets", () => ({ clearWidgets: () => Promise.resolve() }));

// What the layout's stack draws: a probe that says what the draft holds, in words a person could read.
jest.mock("expo-router", () => {
  const { mockExpoRouter } = jest.requireActual<{
    mockExpoRouter: { Stack: { Screen: unknown } };
  }>("../support/expoRouterMock");
  const { createElement } = jest.requireActual<typeof import("react")>("react");

  return {
    ...mockExpoRouter,
    Stack: Object.assign(
      () =>
        createElement(
          jest.requireActual<{ DraftProbe: () => ReactNode }>("../support/goalDraftProbe")
            .DraftProbe,
        ),
      mockExpoRouter.Stack,
    ),
  };
});

const ACCOUNT_KEY = goalDraftStorageKey(FIRST_ACCOUNT_ID);

function providerFor(props: {
  accountId?: string;
  initialAnswers?: typeof sampleAnswers;
  keptAnswers?: typeof sampleAnswers;
}) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <GoalDraftProvider {...props}>{children}</GoalDraftProvider>;
  };
}

async function settle(): Promise<void> {
  await act(async () => {
    await takeNothing();
  });
}
const takeNothing = () => takeKeptGoalAnswers("no-account-has-this-id");

beforeEach(() => {
  resetKeptStore();
  resetRouterMock();
  resetTrainingGoalsRead();
  resetSupabaseMock();
  mockIsOnline = true;
  mockStoredUserId = FIRST_ACCOUNT_ID;
});

afterEach(async () => {
  await cleanup();
});

describe("the draft provider keeping finished answers while offline", () => {
  it("should keep a finished, changed draft under the account's key when the phone is offline", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });

    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();

    expect([...keptStoreControl.items.keys()]).toStrictEqual([ACCOUNT_KEY]);
    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual(
      changedSampleAnswers,
    );
  });

  it("should write nothing while the phone is online", async () => {
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });

    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should write nothing for a draft that has not changed from the one the flow opened with", async () => {
    mockIsOnline = false;

    await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should never keep a half answered draft", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID }),
    });

    await act(() => {
      result.current.answer({ goal: "aesthetic", days_per_week: 3 });
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should write again when the phone goes offline after the draft was finished", async () => {
    const { result, rerender } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    mockIsOnline = false;

    await rerender({});
    await settle();

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual(
      changedSampleAnswers,
    );
  });

  it("should overwrite the kept answers with each change", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await act(() => {
      result.current.answer({ days_per_week: 5 });
    });
    await settle();

    await expect(takeKeptGoalAnswers(FIRST_ACCOUNT_ID)).resolves.toStrictEqual({
      ...changedSampleAnswers,
      days_per_week: 5,
    });
  });

  it("should remove what it kept once the draft is no longer finished", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();
    expect(keptStoreControl.items.size).toBe(1);

    await act(() => {
      result.current.answer({ session_minutes: undefined });
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should remove what it kept once the answers are back to the stored goal's", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();
    expect(keptStoreControl.items.size).toBe(1);

    await act(() => {
      result.current.answer({ session_minutes: sampleAnswers.session_minutes });
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should not touch the store at all for a draft that is not finished while the phone is online", async () => {
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });

    await act(() => {
      result.current.answer({ session_minutes: undefined });
    });

    expect(keptStoreControl.calls).toStrictEqual([]);
  });

  it("should write nothing when it has no account to keep them for", async () => {
    mockIsOnline = false;
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ initialAnswers: sampleAnswers }),
    });

    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should remove what it kept when the flow unmounts", async () => {
    mockIsOnline = false;
    const { result, unmount } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });
    await act(() => {
      result.current.answer({ session_minutes: 60 });
    });
    await settle();
    expect(keptStoreControl.items.size).toBe(1);

    await unmount();
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should start from the kept answers, and count changes against the stored goal", async () => {
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({
        accountId: FIRST_ACCOUNT_ID,
        initialAnswers: sampleAnswers,
        keptAnswers: changedSampleAnswers,
      }),
    });

    expect(result.current.draft).toStrictEqual(changedSampleAnswers);
    expect(result.current.hasChanges).toBe(true);
    expect(result.current.openedWithKeptAnswers).toBe(true);
  });

  it("should say the flow was not opened with kept answers when it was not", async () => {
    const { result } = await renderHook(() => useGoalDraft(), {
      wrapper: providerFor({ accountId: FIRST_ACCOUNT_ID, initialAnswers: sampleAnswers }),
    });

    expect(result.current.openedWithKeptAnswers).toBe(false);
  });
});

function renderLayout() {
  return render(
    <ThemeProvider fixedPreference="dark">
      <GoalLayout />
    </ThemeProvider>,
  );
}

describe("the goal layout reading the kept answers", () => {
  it("should open with the kept answers of this account as the draft, and remove them", async () => {
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Changed" })).toBeOnTheScreen();
    expect(screen.getByText("60 minutes")).toBeOnTheScreen();
    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should count changes against the stored goal and not against the kept answers", async () => {
    trainingGoalsRead.row = { ...storedGoalRow, ...sampleAnswers };
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Changed" })).toBeOnTheScreen();
  });

  it("should write the kept answers again when the phone is still offline", async () => {
    mockIsOnline = false;
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));

    await renderLayout();
    await screen.findByRole("heading", { name: "Changed" });
    await settle();

    expect(keptStoreControl.items.has(ACCOUNT_KEY)).toBe(true);
  });

  it("should show the shipped skeleton, with its name, while it reads", async () => {
    let release = () => {};
    keptStoreControl.readGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));

    await renderLayout();

    expect(screen.getByRole("status", { name: GOAL_SCREEN.loadingName })).toBeOnTheScreen();
    expect(screen.queryByRole("heading", { name: "Changed" })).not.toBeOnTheScreen();

    await act(() => {
      release();
    });
    expect(await screen.findByRole("heading", { name: "Changed" })).toBeOnTheScreen();
  });

  it("should never read the answers kept for another account, and open as it does today", async () => {
    keptStoreControl.items.set(
      goalDraftStorageKey(SECOND_ACCOUNT_ID),
      JSON.stringify(sampleAnswers),
    );

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Unchanged" })).toBeOnTheScreen();
    expect(keptStoreControl.items.has(goalDraftStorageKey(SECOND_ACCOUNT_ID))).toBe(true);
  });

  it("should open as it does today when no one is signed in", async () => {
    mockStoredUserId = null;
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(sampleAnswers));

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Unchanged" })).toBeOnTheScreen();
  });

  it("should open as it does today, and log nothing, when the store cannot be read", async () => {
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const consoleWarn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const consoleLog = jest.spyOn(console, "log").mockImplementation(() => undefined);
    keptStoreControl.failReads = true;

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Unchanged" })).toBeOnTheScreen();
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
    expect(consoleLog).not.toHaveBeenCalled();
    consoleError.mockRestore();
    consoleWarn.mockRestore();
    consoleLog.mockRestore();
  });

  it("should open as it does today, and remove it, when the store holds something that is not answers", async () => {
    keptStoreControl.items.set(ACCOUNT_KEY, "garbage");

    await renderLayout();

    expect(await screen.findByRole("heading", { name: "Unchanged" })).toBeOnTheScreen();
    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should remove the kept answers when the flow closes", async () => {
    mockIsOnline = false;
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));
    const { unmount } = await renderLayout();
    await screen.findByRole("heading", { name: "Changed" });
    await settle();
    expect(keptStoreControl.items.size).toBe(1);

    await unmount();
    await settle();

    expect(keptStoreControl.items.size).toBe(0);
  });
});

describe("the goal flow's own address", () => {
  it("should open Your priorities when the flow was opened with kept answers", async () => {
    await render(
      <GoalDraftProvider
        accountId={FIRST_ACCOUNT_ID}
        initialAnswers={sampleAnswers}
        keptAnswers={changedSampleAnswers}
      >
        <GoalIndex />
      </GoalDraftProvider>,
    );

    expect(routerMock.redirect).toHaveBeenCalledWith(goalSummaryPath());
  });

  it("should open the first question when nothing was kept and no goal is stored", async () => {
    await render(
      <GoalDraftProvider accountId={FIRST_ACCOUNT_ID}>
        <GoalIndex />
      </GoalDraftProvider>,
    );

    expect(routerMock.redirect).toHaveBeenCalledWith(goalQuestionPath(1));
  });

  it("should still show the Goal screen when a goal is stored and nothing was kept", async () => {
    trainingGoalsRead.row = { ...storedGoalRow, ...sampleAnswers };

    await render(
      <ThemeProvider fixedPreference="dark">
        <GoalDraftProvider accountId={FIRST_ACCOUNT_ID} initialAnswers={sampleAnswers}>
          <GoalIndex />
        </GoalDraftProvider>
      </ThemeProvider>,
    );

    expect(routerMock.redirect).not.toHaveBeenCalled();
  });
});

describe("signing out and deleting the account", () => {
  it("should remove the answers kept for the signed in account when the person signs out", async () => {
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(sampleAnswers));

    await signOut();

    expect(keptStoreControl.items.size).toBe(0);
    expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("should remove them before the session is gone, so the account is still known", async () => {
    keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(sampleAnswers));
    mockSupabaseClient.auth.signOut.mockImplementation(() => {
      mockStoredUserId = null;
      return Promise.resolve({ error: null });
    });

    await signOut();

    expect(keptStoreControl.items.size).toBe(0);
  });

  it("should leave the answers of another account alone", async () => {
    keptStoreControl.items.set(
      goalDraftStorageKey(SECOND_ACCOUNT_ID),
      JSON.stringify(sampleAnswers),
    );

    await signOut();

    expect(keptStoreControl.items.has(goalDraftStorageKey(SECOND_ACCOUNT_ID))).toBe(true);
  });

  it("should still sign out when the store cannot be emptied", async () => {
    keptStoreControl.failRemovals = true;

    await signOut();

    expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("should still sign out when the stored session cannot be read", async () => {
    mockStoredUserId = null;

    await signOut();

    expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("should remove the answers kept for the account when it is deleted", async () => {
    await keepGoalAnswers(FIRST_ACCOUNT_ID, sampleAnswers);

    await removeAccountDeviceData(FIRST_ACCOUNT_ID);

    expect(keptStoreControl.items.size).toBe(0);
  });

  // Last, because a removal that never ends holds back every step of the store after it.
  it("should still sign out when the removal never ends", async () => {
    jest.useFakeTimers();
    try {
      keptStoreControl.removalGate = new Promise<void>(() => undefined);
      keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(sampleAnswers));

      const signingOut = signOut();
      await jest.advanceTimersByTimeAsync(KEPT_ANSWERS_STEP_TIMEOUT_IN_MILLISECONDS);
      await signingOut;

      expect(mockSupabaseClient.auth.signOut).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  // Last, with the removal test above, because a step that never ends holds back every step after it.
  it("should open as it does today when the kept answers cannot be read in time", async () => {
    jest.useFakeTimers();
    try {
      keptStoreControl.readGate = new Promise<void>(() => undefined);
      keptStoreControl.items.set(ACCOUNT_KEY, JSON.stringify(changedSampleAnswers));

      await renderLayout();
      expect(screen.getByRole("status", { name: GOAL_SCREEN.loadingName })).toBeOnTheScreen();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(KEPT_ANSWERS_STEP_TIMEOUT_IN_MILLISECONDS);
      });

      expect(screen.getByRole("heading", { name: "Unchanged" })).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });
});
