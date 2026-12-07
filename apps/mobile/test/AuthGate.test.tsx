import { KeyLowProvider } from "@keylow/api-client";
import { TERMS_VERSION } from "@keylow/core/copy";
import { setUser } from "@sentry/react-native";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, Text } from "react-native";

import { AuthGate } from "../components/AuthGate";
import {
  announceAccountDeleted,
  hasAccountDeletedNotice,
  takeAccountDeletedNotice,
} from "../lib/accountDeletion/accountDeletedNotice";
import {
  getCelebrationState,
  getQueuedIds,
  recordCelebrations,
} from "../lib/achievements/celebrationStore";
import { announceNewTargets, hasNewTargets, takeNewTargets } from "../lib/checkinToast";
import {
  beginRecipePrefill,
  markRecipePrefillSaved,
  peekRecipePrefill,
  savedRecipeIdOfDraft,
} from "../lib/recipePrefill";
import { resetRecipePrefillForTests } from "../lib/recipePrefill/testing";
import { scheduledRemindersStorageKey } from "../lib/reminderScheduler";
import { ThemeProvider } from "../lib/theme";
import { notificationsState, resetNotificationsMock } from "./support/expoNotificationsMock";
import { resetRouterMock, routerMock } from "./support/expoRouterMock";
import {
  emitAuthStateChange,
  fakeSession,
  resetSupabaseMock,
  mockSupabaseClient,
  unsubscribeMock,
} from "./support/supabaseMock";
import {
  createTestQueryClient,
  resetTermsBackend,
  termsBackend,
  termsClient,
} from "./support/termsBackend";

import type { QueryClient } from "@tanstack/react-query";

jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@keylow/api-client", () => ({
  ...jest.requireActual<object>("@keylow/api-client"),
  markAchievementsSeen: jest.fn(() => Promise.resolve()),
}));
jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("./support/expoRouterMock").mockExpoRouter,
);
const mockStorageItems = new Map<string, string>();
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => Promise.resolve(mockStorageItems.get(key) ?? null),
    setItem: (key: string, value: string) => {
      mockStorageItems.set(key, value);
      return Promise.resolve();
    },
    removeItem: (key: string) => {
      mockStorageItems.delete(key);
      return Promise.resolve();
    },
  },
}));
jest.mock(
  "expo-notifications",
  () =>
    jest.requireActual<typeof import("./support/expoNotificationsMock")>(
      "./support/expoNotificationsMock",
    ).mockExpoNotifications,
);
jest.mock("../lib/supabase", () => ({
  supabase: jest.requireActual<{ mockSupabaseClient: unknown }>("./support/supabaseMock")
    .mockSupabaseClient,
}));

let queryClient: QueryClient;

// A signed in user in these tests has accepted the current Terms, so the terms gate has nothing to say.
async function renderGate(
  readStoredUserId: () => Promise<string | null> = () => Promise.resolve(null),
) {
  queryClient = createTestQueryClient();
  await render(
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={termsClient} queryClient={queryClient}>
        <AuthGate readStoredUserId={readStoredUserId}>
          <Text>Protected content</Text>
        </AuthGate>
      </KeyLowProvider>
    </ThemeProvider>,
  );
}

describe("AuthGate", () => {
  beforeEach(() => {
    resetRouterMock();
    resetNotificationsMock();
    mockStorageItems.clear();
    resetSupabaseMock();
    resetTermsBackend();
    termsBackend.row = {
      terms_accepted_at: "2026-10-15T09:30:00+00:00",
      terms_version: TERMS_VERSION,
    };
  });

  afterEach(async () => {
    await cleanup();
    queryClient.clear();
  });

  it("should redirect to sign-in when there is no session and the route is in the tabs", async () => {
    routerMock.segments = ["(tabs)", "diary"];

    await renderGate();

    expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
  });

  it("should redirect to the dashboard when a session exists and the route is in the auth group", async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: fakeSession },
      error: null,
    });
    routerMock.segments = ["(auth)", "sign-in"];

    await renderGate();

    expect(routerMock.replace).toHaveBeenCalledWith("/(tabs)/dashboard");
  });

  it("should not redirect while the session is still loading", async () => {
    mockSupabaseClient.auth.getSession.mockReturnValue(new Promise(() => undefined));
    routerMock.segments = ["(tabs)", "diary"];

    await renderGate();

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("should leave a signed-out user on the auth callback route", async () => {
    routerMock.segments = ["auth", "callback"];

    await renderGate();

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("should leave a signed-out user on the sign-in screen", async () => {
    routerMock.segments = ["(auth)", "sign-in"];

    await renderGate();

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("should leave a signed-in user in the tabs", async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: fakeSession },
      error: null,
    });
    routerMock.segments = ["(tabs)", "diary"];

    await renderGate();

    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  describe("when Supabase answers with no session and an error", () => {
    it("should keep a signed in user in the tabs when the error is a lost connection", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthRetryableFetchError("Network request failed", 0),
      });
      routerMock.segments = ["(tabs)", "diary"];

      await renderGate();

      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should not undo that when Supabase then repeats the first event with no session", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthRetryableFetchError("Network request failed", 0),
      });
      routerMock.segments = ["(tabs)", "diary"];
      await renderGate();

      await act(() => {
        emitAuthStateChange("INITIAL_SESSION", null);
      });

      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should still sign the user out when Supabase then reports a sign out", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthRetryableFetchError("Network request failed", 0),
      });
      routerMock.segments = ["(tabs)", "diary"];
      await renderGate();

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
    });

    it("should redirect to sign-in when the error is not a lost connection", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: null },
        error: new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found"),
      });
      routerMock.segments = ["(tabs)", "diary"];

      await renderGate();

      expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
  });

  it("should count a password recovery event with a session as signed in", async () => {
    // The set new password screen depends on this: the reset link signs the person in, so the gate
    // treats them as any other signed in person and takes them out of the sign-in screens.
    routerMock.segments = ["(auth)", "sign-in"];
    await renderGate();

    await act(() => {
      emitAuthStateChange("PASSWORD_RECOVERY", fakeSession);
    });

    expect(routerMock.replace).toHaveBeenCalledWith("/(tabs)/dashboard");
    expect(routerMock.replace).not.toHaveBeenCalledWith("/(auth)/sign-in");
  });

  it("should redirect to sign-in when the user signs out", async () => {
    mockSupabaseClient.auth.getSession.mockResolvedValue({
      data: { session: fakeSession },
      error: null,
    });
    routerMock.segments = ["(tabs)", "more"];
    await renderGate();

    await act(() => {
      emitAuthStateChange("SIGNED_OUT", null);
    });

    expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
  });

  describe("the achievements waiting to be celebrated", () => {
    const queueEntries = (entries: { id: "month-strong" | "bullseye"; isNew: boolean }[]) =>
      act(() => {
        recordCelebrations(
          { entries, extras: null, notification: null, backfillSummary: null },
          true,
        );
      });

    beforeEach(() => {
      Object.assign(AppState, { currentState: "active" });
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
    });

    it("should close an open moment and forget the queue when the user signs out", async () => {
      await renderGate();
      await queueEntries([{ id: "month-strong", isNew: true }]);
      expect(await screen.findByRole("heading", { name: "Month Strong" })).toBeOnTheScreen();
      await queueEntries([{ id: "bullseye", isNew: false }]);

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      await waitFor(() => {
        expect(screen.queryByRole("heading", { name: "Month Strong" })).not.toBeOnTheScreen();
      });
      expect(getCelebrationState().entries).toEqual([]);
      expect(getQueuedIds()).toEqual([]);
    });

    it("should hand the next account an empty queue when the user changes with no sign-out between", async () => {
      Object.assign(AppState, { currentState: "background" });
      await renderGate();
      await queueEntries([{ id: "bullseye", isNew: false }]);
      expect(getCelebrationState().entries).toHaveLength(1);

      await act(() => {
        emitAuthStateChange("SIGNED_IN", {
          ...fakeSession,
          user: { ...fakeSession.user, id: "another-user-id" },
        });
      });

      await waitFor(() => {
        expect(getCelebrationState().entries).toEqual([]);
      });
      expect(getQueuedIds()).toEqual([]);
    });
  });

  describe("the achievement sync and celebration mounted for the signed in account", () => {
    beforeEach(() => {
      Object.assign(AppState, { currentState: "active" });
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
    });

    it("should not make React warn about two children with the same key", async () => {
      const consoleError = jest.spyOn(console, "error").mockImplementation(() => undefined);

      let duplicateKeyWarnings: unknown[][] = [];
      try {
        await renderGate();
        duplicateKeyWarnings = consoleError.mock.calls.filter((call) =>
          call.some((part) => String(part).includes("two children with the same key")),
        );
      } finally {
        consoleError.mockRestore();
      }
      expect(duplicateKeyWarnings).toEqual([]);
    });

    it("should close a celebration on screen when the account changes with no sign-out between", async () => {
      await renderGate();
      await act(() => {
        recordCelebrations(
          {
            entries: [{ id: "month-strong", isNew: true }],
            extras: null,
            notification: null,
            backfillSummary: null,
          },
          true,
        );
      });
      expect(await screen.findByRole("heading", { name: "Month Strong" })).toBeOnTheScreen();

      await act(() => {
        emitAuthStateChange("SIGNED_IN", {
          ...fakeSession,
          user: { ...fakeSession.user, id: "another-user-id" },
        });
      });

      await waitFor(() => {
        expect(screen.queryByRole("heading", { name: "Month Strong" })).not.toBeOnTheScreen();
      });
    });
  });

  describe("the reminders when nobody is signed in", () => {
    const scheduleOurs = () => {
      for (const identifier of ["keylow-reminder:train:1", "someone-else:1"]) {
        notificationsState.scheduled.set(identifier, {
          identifier,
          content: {},
          trigger: { type: "date", date: 1 },
        });
      }
      mockStorageItems.set(
        scheduledRemindersStorageKey,
        JSON.stringify([
          { type: "train", fireAt: "2026-10-21T16:30:00.000Z", variantId: "train-1" },
        ]),
      );
    };

    it("should cancel ours and no other app's, and forget the stored plan, when the start finds no session", async () => {
      scheduleOurs();
      routerMock.segments = ["(auth)", "sign-in"];

      await renderGate();

      await waitFor(() => {
        expect([...notificationsState.scheduled.keys()]).toEqual(["someone-else:1"]);
      });
      await waitFor(() => {
        expect(mockStorageItems.get(scheduledRemindersStorageKey)).toBe("[]");
      });
    });

    it("should cancel ours when a signed in user signs out while it is mounted", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
      await renderGate();
      scheduleOurs();

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      await waitFor(() => {
        expect([...notificationsState.scheduled.keys()]).toEqual(["someone-else:1"]);
      });
    });

    it("should leave them alone while a user is signed in", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
      scheduleOurs();

      await renderGate();

      expect(notificationsState.scheduled.size).toBe(2);
    });
  });

  describe("the user Sentry reports errors for", () => {
    beforeEach(() => {
      jest.mocked(setUser).mockClear();
    });

    it("should be the signed in account's id, and nothing else about them", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: { ...fakeSession, user: { ...fakeSession.user, email: "a@b.com" } } },
        error: null,
      });
      routerMock.segments = ["(tabs)", "diary"];

      await renderGate();

      expect(setUser).toHaveBeenCalledWith({ id: "user-id" });
      expect(JSON.stringify(jest.mocked(setUser).mock.calls)).not.toContain("a@b.com");
    });

    it("should be the stored account's id while Supabase has not answered", async () => {
      mockSupabaseClient.auth.getSession.mockReturnValue(new Promise(() => undefined));
      routerMock.segments = ["(tabs)", "diary"];

      await renderGate(() => Promise.resolve("stored-user-id"));

      expect(setUser).toHaveBeenCalledWith({ id: "stored-user-id" });
    });

    it("should be the account that signs in", async () => {
      routerMock.segments = ["(auth)", "sign-in"];
      await renderGate();

      await act(() => {
        emitAuthStateChange("SIGNED_IN", fakeSession);
      });

      expect(setUser).toHaveBeenCalledWith({ id: "user-id" });
    });

    // Supabase answers after the stored id is read, as it does while it tries to refresh an expired token.
    type SessionAnswer = Awaited<ReturnType<typeof mockSupabaseClient.auth.getSession>>;
    async function renderWithStoredAccountThenAnswer(answer: SessionAnswer) {
      let answerSession: (answer: SessionAnswer) => void = () => undefined;
      mockSupabaseClient.auth.getSession.mockReturnValue(
        new Promise<SessionAnswer>((resolve) => {
          answerSession = resolve;
        }),
      );
      routerMock.segments = ["(tabs)", "diary"];
      await renderGate(() => Promise.resolve("stored-user-id"));
      expect(setUser).toHaveBeenCalledWith({ id: "stored-user-id" });

      await act(() => {
        answerSession(answer);
      });
    }

    it("should be cleared when Supabase finds no session for the stored account", async () => {
      await renderWithStoredAccountThenAnswer({
        data: { session: null },
        error: new AuthApiError("Invalid Refresh Token", 400, "refresh_token_not_found"),
      });

      expect(setUser).toHaveBeenLastCalledWith(null);
    });

    it("should be kept when Supabase cannot be reached, which leaves the stored account signed in", async () => {
      await renderWithStoredAccountThenAnswer({
        data: { session: null },
        error: new AuthRetryableFetchError("Network request failed", 0),
      });

      expect(setUser).not.toHaveBeenCalledWith(null);
    });

    it("should be set once for the account, however many times its session is refreshed", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
      await renderGate();

      await act(() => {
        emitAuthStateChange("TOKEN_REFRESHED", fakeSession);
      });

      expect(setUser).toHaveBeenCalledTimes(1);
    });

    it("should be cleared when the user signs out", async () => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "more"];
      await renderGate();

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      expect(setUser).toHaveBeenLastCalledWith(null);
    });
  });

  describe("the check-in toast signal", () => {
    beforeEach(() => {
      mockSupabaseClient.auth.getSession.mockResolvedValue({
        data: { session: fakeSession },
        error: null,
      });
      routerMock.segments = ["(tabs)", "diary"];
    });

    afterEach(() => {
      takeNewTargets();
    });

    it("should be cleared when the user signs out, so the next account does not see it", async () => {
      await renderGate();
      announceNewTargets();

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      expect(hasNewTargets()).toBe(false);
    });

    it("should be kept when the session is only refreshed", async () => {
      await renderGate();
      announceNewTargets();

      await act(() => {
        emitAuthStateChange("TOKEN_REFRESHED", fakeSession);
      });

      expect(hasNewTargets()).toBe(true);
    });
  });

  describe("a recipe the assistant drafted", () => {
    beforeEach(() => {
      resetRecipePrefillForTests();
      routerMock.segments = ["(tabs)", "diary"];
    });

    it("should be forgotten when the user signs out, with what was saved from it", async () => {
      await renderGate();
      const id = beginRecipePrefill({
        draft: { name: "Chicken", servings: "2", cookedWeight: "", ingredients: [], steps: [] },
        draftKey: "key-a",
        searchWord: null,
      });
      markRecipePrefillSaved("key-b", "55555555-5555-4555-8555-555555555555");

      await act(() => {
        emitAuthStateChange("SIGNED_OUT", null);
      });

      expect(peekRecipePrefill(id)).toBeUndefined();
      expect(savedRecipeIdOfDraft("key-b")).toBeUndefined();
    });

    it("should be kept when the session is only refreshed", async () => {
      await renderGate();
      markRecipePrefillSaved("key-b", "55555555-5555-4555-8555-555555555555");

      await act(() => {
        emitAuthStateChange("TOKEN_REFRESHED", fakeSession);
      });

      expect(savedRecipeIdOfDraft("key-b")).toBeDefined();
    });
  });

  describe("the Storybook route", () => {
    afterEach(() => {
      delete process.env.EXPO_PUBLIC_STORYBOOK;
    });

    it("should leave a signed-out user on the Storybook route when the Storybook flag is on", async () => {
      process.env.EXPO_PUBLIC_STORYBOOK = "true";
      routerMock.segments = ["storybook"];

      await renderGate();

      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should redirect a signed-out user off the Storybook route when the Storybook flag is not set", async () => {
      routerMock.segments = ["storybook"];

      await renderGate();

      expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
    });

    it("should redirect a signed-out user off the Storybook route when the Storybook flag is false", async () => {
      process.env.EXPO_PUBLIC_STORYBOOK = "false";
      routerMock.segments = ["storybook"];

      await renderGate();

      expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
    });

    it("should still redirect a signed-out user in the tabs when the Storybook flag is on", async () => {
      process.env.EXPO_PUBLIC_STORYBOOK = "true";
      routerMock.segments = ["(tabs)", "diary"];

      await renderGate();

      expect(routerMock.replace).toHaveBeenCalledWith("/(auth)/sign-in");
    });
  });

  it("should cover its children with the Ki-Lo mark until the stored session is read", async () => {
    mockSupabaseClient.auth.getSession.mockReturnValue(new Promise(() => undefined));

    await renderGate();

    expect(screen.getByRole("img", { name: "Ki-Lo" })).toBeOnTheScreen();
  });

  it("should take the cover away once the stored session is read", async () => {
    await renderGate();

    expect(screen.queryByRole("img", { name: "Ki-Lo" })).not.toBeOnTheScreen();
  });

  it("should render its children", async () => {
    await renderGate();

    expect(screen.getByText("Protected content")).toBeOnTheScreen();
  });

  it("should unsubscribe from auth changes when it unmounts", async () => {
    await renderGate();

    await screen.unmount();

    expect(unsubscribeMock).toHaveBeenCalled();
  });

  it("should finish an account deletion left unfinished, with nobody signed in", async () => {
    mockStorageItems.set("account.deletionPending", "11111111-1111-4111-8111-111111111111");

    await renderGate();

    await waitFor(() => {
      expect(mockStorageItems.has("account.deletionPending")).toBe(false);
    });
  });

  it("should leave the account deleted notice waiting when the session ends", async () => {
    announceAccountDeleted();
    await renderGate();

    await act(async () => {
      emitAuthStateChange("SIGNED_OUT", null);
      await Promise.resolve();
    });

    expect(hasAccountDeletedNotice()).toBe(true);
    takeAccountDeletedNotice();
  });
});
