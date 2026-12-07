import { KeyLowProvider, keys } from "@keylow/api-client";
import {
  ASSISTANT_SHEET,
  TRAIN_ERROR,
  TRAIN_FIRST_TIME,
  TRAIN_HOME,
  TRAIN_LOADING_NAME,
  TRAIN_NO_ROUTINE,
  TRAIN_OFFLINE_NOTHING_SAVED,
  TRAIN_OFFLINE_TITLE,
  describeOfflineBanner,
} from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { setUpTests } from "react-native-reanimated";

import { TrainScreen } from "../components/TrainScreen";
import { ThemeProvider } from "../lib/theme";
import { buttonsBesidesTheBodyMapCard } from "./support/bodyMapCardButtons";
import { diaryBackend, createDiaryQueryClient } from "./support/diaryBackend";
import { compileKitStyles } from "./support/kitStyles";
import { expectAccessibleNamesInOrder } from "./support/namesInOrder";
import { registerAppStyles } from "./support/nativeWindStyles";
import {
  activeRoutine,
  loggedSession,
  resetTrainBackend,
  trainBackend,
  trainClient,
  trainRequestsTo,
} from "./support/trainBackend";
import { storedGoalRow } from "./support/trainingGoalsRead";

import type { TrainScreenProps } from "../components/TrainScreen";
import type { QueryClient } from "@tanstack/react-query";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

// 17:55 in London on Thursday 15 October 2026, which is BST: the week of Monday 12 October.
jest.mock("../lib/useNow", () => ({ useNow: () => new Date("2026-10-15T16:55:00Z") }));

setUpTests();

let queryClient: QueryClient;

async function renderTrain(props: TrainScreenProps = {}) {
  queryClient = createDiaryQueryClient();
  await render(
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={trainClient} queryClient={queryClient}>
        <TrainScreen {...props} />
      </KeyLowProvider>
    </ThemeProvider>,
  );
}

// The skeleton is hidden from a screen reader, so a test that looks at it asks for hidden elements.
const hidden = { includeHiddenElements: true };

const noHandlers: TrainScreenProps = {};
const allHandlers = () => ({
  onLogSession: jest.fn(),
  onCreateRoutine: jest.fn(),
  onSetGoal: jest.fn(),
});

describe("the Train screen", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/TrainScreen", "app"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetTrainBackend();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
    await act(() => {
      onlineManager.setOnline(true);
    });
    queryClient.clear();
  });

  describe("the Assistant button in the header", () => {
    it("should be drawn when a handler is given and call it when pressed", async () => {
      const onOpenAssistant = jest.fn();
      const user = userEvent.setup();
      await renderTrain({ onOpenAssistant });

      await user.press(await screen.findByRole("button", { name: ASSISTANT_SHEET.title }));

      expect(onOpenAssistant).toHaveBeenCalledTimes(1);
    });

    it("should not be drawn without a handler, so it is never a dead control", async () => {
      await renderTrain();

      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });
      expect(screen.queryByRole("button", { name: ASSISTANT_SHEET.title })).toBeNull();
    });

    it("should be drawn on the first visit, where Routines is not", async () => {
      await renderTrain({ onOpenAssistant: jest.fn(), onOpenRoutines: jest.fn() });

      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });
      expect(screen.getByRole("button", { name: ASSISTANT_SHEET.title })).toBeOnTheScreen();
    });

    it("should be drawn while the home loads", async () => {
      trainBackend.hungTables.add("routines");
      await renderTrain({ onOpenAssistant: jest.fn() });
      await screen.findByRole("status", { name: TRAIN_LOADING_NAME });

      expect(screen.getByRole("button", { name: ASSISTANT_SHEET.title })).toBeOnTheScreen();
    });

    it("should not be drawn when the home fails to load, which keeps the title alone", async () => {
      trainBackend.failingTables.add("routines");
      await renderTrain({
        onOpenAssistant: jest.fn(),
        onOpenHistory: jest.fn(),
        onOpenRoutines: jest.fn(),
      });
      await screen.findByText(TRAIN_ERROR.title);

      expect(screen.queryByRole("button", { name: ASSISTANT_SHEET.title })).toBeNull();
      expect(screen.queryByRole("button", { name: TRAIN_HOME.historyLink })).toBeNull();
    });

    it("should draw the three header buttons in the order Assistant, History, Routines", async () => {
      trainBackend.routine = activeRoutine;
      await renderTrain({
        onOpenAssistant: jest.fn(),
        onOpenHistory: jest.fn(),
        onOpenRoutines: jest.fn(),
      });
      await screen.findByRole("button", { name: TRAIN_HOME.routinesLink });

      expectAccessibleNamesInOrder(
        screen.getAllByRole("button", { name: /^(Assistant|History|Routines)$/ }),
        [ASSISTANT_SHEET.title, TRAIN_HOME.historyLink, TRAIN_HOME.routinesLink],
      );
    });

    it("should draw no visible History or Routines words, which stay the buttons' names", async () => {
      trainBackend.routine = activeRoutine;
      await renderTrain({
        onOpenAssistant: jest.fn(),
        onOpenHistory: jest.fn(),
        onOpenRoutines: jest.fn(),
      });
      await screen.findByRole("button", { name: TRAIN_HOME.routinesLink });

      expect(screen.queryByText(TRAIN_HOME.historyLink)).toBeNull();
      expect(screen.queryByText(TRAIN_HOME.routinesLink)).toBeNull();
    });
  });

  describe("the History link in the header", () => {
    it("should be drawn when a handler is given and call it when pressed", async () => {
      const onOpenHistory = jest.fn();
      const user = userEvent.setup();
      await renderTrain({ onOpenHistory });

      await user.press(await screen.findByRole("button", { name: TRAIN_HOME.historyLink }));

      expect(onOpenHistory).toHaveBeenCalledTimes(1);
    });

    it("should not be drawn without a handler, so it is never a dead control", async () => {
      await renderTrain();

      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });
      expect(screen.queryByRole("button", { name: TRAIN_HOME.historyLink })).toBeNull();
    });
  });

  describe("the first visit: no routine and no session, ever", () => {
    it("should show the title, the body map at rest and the Train with Ki-Lo card with its three lines", async () => {
      await renderTrain();

      expect(
        await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title }),
      ).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: TRAIN_HOME.title })).toBeOnTheScreen();
      expect(screen.getByRole("img", { name: TRAIN_FIRST_TIME.figureLabel })).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_FIRST_TIME.body)).toBeOnTheScreen();
      expect(screen.getAllByRole("listitem")).toHaveLength(TRAIN_FIRST_TIME.points.length);
      for (const point of TRAIN_FIRST_TIME.points) {
        expect(screen.getByRole("listitem", { name: point })).toBeOnTheScreen();
      }
    });

    it("should not show the no routine card", async () => {
      await renderTrain();
      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });

      expect(screen.queryByRole("heading", { name: TRAIN_NO_ROUTINE.title })).not.toBeOnTheScreen();
    });

    it("should draw no button when no handler is given", async () => {
      await renderTrain(noHandlers);
      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });

      expect(screen.queryByRole("button")).not.toBeOnTheScreen();
    });

    it("should draw Set your goal and Log a session when their handlers are given, and call them", async () => {
      const handlers = allHandlers();
      const user = userEvent.setup();
      await renderTrain(handlers);

      await user.press(await screen.findByRole("button", { name: TRAIN_FIRST_TIME.goalAction }));
      await user.press(screen.getByRole("button", { name: TRAIN_FIRST_TIME.logAction }));

      expect(handlers.onSetGoal).toHaveBeenCalledTimes(1);
      expect(handlers.onLogSession).toHaveBeenCalledTimes(1);
      expect(handlers.onCreateRoutine).not.toHaveBeenCalled();
    });

    it("should draw only the buttons whose handler is given", async () => {
      await renderTrain({ onSetGoal: jest.fn() });

      expect(
        await screen.findByRole("button", { name: TRAIN_FIRST_TIME.goalAction }),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: TRAIN_FIRST_TIME.logAction }),
      ).not.toBeOnTheScreen();
    });
  });

  describe("the first visit against the board", () => {
    it("should lay each of the three lines out as a row with 12 points between the tile and the words", async () => {
      await renderTrain();
      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });

      for (const line of screen.getAllByRole("listitem")) {
        expect(line).toHaveStyle({ flexDirection: "row", alignItems: "center", columnGap: 12 });
      }
    });
  });

  describe("sessions but no routine", () => {
    beforeEach(() => {
      trainBackend.sessions = [loggedSession];
    });

    it("should show the No routine yet card with its sentence, and not the first visit", async () => {
      await renderTrain();

      expect(
        await screen.findByRole("heading", { name: TRAIN_NO_ROUTINE.title }),
      ).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_NO_ROUTINE.body)).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: TRAIN_FIRST_TIME.title })).not.toBeOnTheScreen();
    });

    it("should draw no button when no handler is given", async () => {
      await renderTrain(noHandlers);
      await screen.findByRole("heading", { name: TRAIN_NO_ROUTINE.title });

      expect(screen.queryByRole("button", buttonsBesidesTheBodyMapCard)).not.toBeOnTheScreen();
    });

    it("should draw Create routine and Log a session anyway when their handlers are given, and call them", async () => {
      const handlers = allHandlers();
      const user = userEvent.setup();
      await renderTrain(handlers);

      await user.press(await screen.findByRole("button", { name: TRAIN_NO_ROUTINE.createAction }));
      await user.press(screen.getByRole("button", { name: TRAIN_NO_ROUTINE.logAction }));

      expect(handlers.onCreateRoutine).toHaveBeenCalledTimes(1);
      expect(handlers.onLogSession).toHaveBeenCalledTimes(1);
      expect(handlers.onSetGoal).not.toHaveBeenCalled();
    });
  });

  describe("with a routine", () => {
    it("should show neither the first visit nor the no routine card", async () => {
      trainBackend.routine = activeRoutine;
      trainBackend.sessions = [loggedSession];
      await renderTrain(allHandlers());
      await waitFor(() => {
        expect(trainRequestsTo("routines")).toBeGreaterThan(0);
      });
      await waitFor(() => {
        expect(screen.queryByRole("status", { name: TRAIN_LOADING_NAME })).not.toBeOnTheScreen();
      });

      expect(screen.queryByRole("heading", { name: TRAIN_FIRST_TIME.title })).not.toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: TRAIN_NO_ROUTINE.title })).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", buttonsBesidesTheBodyMapCard)).not.toBeOnTheScreen();
    });
  });

  describe("the Routines link", () => {
    const routinesLink = { name: TRAIN_HOME.routinesLink };

    it("should open the routines from the header on a Train home with a routine", async () => {
      trainBackend.routine = activeRoutine;
      const onOpenRoutines = jest.fn();
      const user = userEvent.setup();
      await renderTrain({ onOpenRoutines });

      await user.press(await screen.findByRole("button", routinesLink));

      expect(onOpenRoutines).toHaveBeenCalledTimes(1);
    });

    it("should draw it beside the title on the no routine card too", async () => {
      trainBackend.sessions = [loggedSession];
      await renderTrain({ onOpenRoutines: jest.fn() });

      expect(await screen.findByRole("button", routinesLink)).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: TRAIN_NO_ROUTINE.title })).toBeOnTheScreen();
    });

    it("should leave it out of the first visit, as the board does", async () => {
      await renderTrain({ onOpenRoutines: jest.fn() });
      await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title });

      expect(screen.queryByRole("button", routinesLink)).not.toBeOnTheScreen();
    });

    it("should leave it out while the home loads and when it fails to load", async () => {
      trainBackend.hungTables.add("routines");
      await renderTrain({ onOpenRoutines: jest.fn() });
      await screen.findByRole("status", { name: TRAIN_LOADING_NAME });

      expect(screen.queryByRole("button", routinesLink)).not.toBeOnTheScreen();

      await cleanup();
      queryClient.clear();
      resetTrainBackend();
      trainBackend.failingTables.add("routines");
      await renderTrain({ onOpenRoutines: jest.fn() });
      await screen.findByText(TRAIN_ERROR.title);

      expect(screen.queryByRole("button", routinesLink)).not.toBeOnTheScreen();
    });

    it("should not be drawn when no handler is given", async () => {
      trainBackend.routine = activeRoutine;
      await renderTrain(noHandlers);
      await waitFor(() => {
        expect(trainRequestsTo("routines")).toBeGreaterThan(0);
      });

      expect(screen.queryByRole("button", routinesLink)).not.toBeOnTheScreen();
    });

    it("should stay pressable offline, since the routines are read from the phone", async () => {
      trainBackend.routine = activeRoutine;
      await renderTrain({ onOpenRoutines: jest.fn() });
      await screen.findByRole("button", routinesLink);
      await act(() => {
        onlineManager.setOnline(false);
      });

      expect(screen.getByRole("button", routinesLink)).not.toBeDisabled();
    });
  });

  describe("with a routine, the sessions are not needed", () => {
    it("should not read the sessions, since a routine already says it is not a first visit", async () => {
      trainBackend.routine = activeRoutine;
      await renderTrain();
      await waitFor(() => {
        expect(screen.queryByRole("status", { name: TRAIN_LOADING_NAME })).not.toBeOnTheScreen();
      });

      expect(trainRequestsTo("workout_sessions")).toBe(0);
    });

    it("should not wait for, or fail on, a sessions read that never answers or fails", async () => {
      trainBackend.routine = activeRoutine;
      trainBackend.hungTables.add("workout_sessions");
      trainBackend.failingTables.add("workout_sessions");
      await renderTrain();

      await waitFor(() => {
        expect(screen.queryByRole("status", { name: TRAIN_LOADING_NAME })).not.toBeOnTheScreen();
      });
      expect(screen.queryByText(TRAIN_ERROR.title)).not.toBeOnTheScreen();
    });
  });

  describe("loading", () => {
    beforeEach(() => {
      trainBackend.hungTables.add("routines");
    });

    it("should keep the title and show the skeleton, named as loading, and no card", async () => {
      await renderTrain(allHandlers());

      expect(await screen.findByRole("status", { name: TRAIN_LOADING_NAME })).toBeOnTheScreen();
      expect(screen.getByTestId("skeleton-train-home", hidden)).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: TRAIN_HOME.title })).toBeOnTheScreen();
      expect(screen.queryByRole("button")).not.toBeOnTheScreen();
    });

    it("should start the skeleton clear, so a quick load never flickers", async () => {
      await renderTrain();
      await screen.findByRole("status", { name: TRAIN_LOADING_NAME });

      expect(screen.getByTestId("skeleton", hidden)).toHaveStyle({ opacity: 0 });
    });
  });

  describe("a failed load", () => {
    it("should show the error card in place of the content, with the title kept", async () => {
      trainBackend.failingTables.add("routines");
      await renderTrain(allHandlers());

      expect(await screen.findByText(TRAIN_ERROR.title)).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_ERROR.body)).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: TRAIN_HOME.title })).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: TRAIN_FIRST_TIME.title })).not.toBeOnTheScreen();
    });

    it("should read again when Try again is pressed, and show the content once it loads", async () => {
      trainBackend.failingTables.add("routines");
      const user = userEvent.setup();
      await renderTrain();
      await user.press(await screen.findByRole("button", { name: TRAIN_ERROR.action }));
      const readsAfterFirstFailure = trainRequestsTo("routines");
      trainBackend.failingTables.clear();

      await user.press(screen.getByRole("button", { name: TRAIN_ERROR.action }));

      expect(
        await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title }),
      ).toBeOnTheScreen();
      expect(trainRequestsTo("routines")).toBeGreaterThan(readsAfterFirstFailure);
    });

    it("should fail when the sessions read fails with no routine, since a first visit cannot be told from no routine", async () => {
      trainBackend.routine = null;
      trainBackend.failingTables.add("workout_sessions");
      await renderTrain();

      expect(await screen.findByText(TRAIN_ERROR.title)).toBeOnTheScreen();
    });

    it("should fail when the time zone read fails", async () => {
      diaryBackend.timeZoneReadFails = true;
      await renderTrain();

      expect(await screen.findByText(TRAIN_ERROR.title)).toBeOnTheScreen();
    });
  });

  describe("offline", () => {
    // 17:52 in London on Thursday 15 October 2026, which is BST.
    const SAVED_AT = new Date("2026-10-15T16:52:00Z").getTime();

    function seedCache(updatedAt: { zone: number; routine: number; session: number }) {
      queryClient = createDiaryQueryClient();
      queryClient.setQueryData(keys.profiles.timeZone, "Europe/London", {
        updatedAt: updatedAt.zone,
      });
      queryClient.setQueryData(keys.training.activeRoutine, null, { updatedAt: updatedAt.routine });
      queryClient.setQueryData(keys.training.hasLoggedSession, false, {
        updatedAt: updatedAt.session,
      });
      queryClient.setQueryData(keys.training.weekSessions("2026-10-12"), [], {
        updatedAt: SAVED_AT,
      });
      queryClient.setQueryData(keys.training.activeSession, null, { updatedAt: SAVED_AT });
      // With no routine the home also waits for the goal read, so the cache holds one (no goal).
      queryClient.setQueryData(keys.training.goals, null, { updatedAt: SAVED_AT });
    }

    async function renderWithCache(props: TrainScreenProps = {}) {
      await render(
        <ThemeProvider fixedPreference="dark">
          <KeyLowProvider client={trainClient} queryClient={queryClient}>
            <TrainScreen {...props} />
          </KeyLowProvider>
        </ThemeProvider>,
      );
    }

    it("should keep the cached content and say when it was saved, without reading again", async () => {
      seedCache({ zone: SAVED_AT, routine: SAVED_AT, session: SAVED_AT });
      onlineManager.setOnline(false);
      await renderWithCache();

      expect(
        await screen.findByRole("heading", { name: TRAIN_FIRST_TIME.title }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole("status", {
          name: `${TRAIN_OFFLINE_TITLE} ${describeOfflineBanner("17:52")}`,
        }),
      ).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(screen.getByText(describeOfflineBanner("17:52"))).toBeOnTheScreen();
      expect(trainRequestsTo("routines")).toBe(0);
    });

    it("should name the oldest of the reads, since the content is no fresher than that", async () => {
      seedCache({
        zone: SAVED_AT,
        routine: SAVED_AT - 2 * 60 * 1000,
        session: SAVED_AT - 60 * 1000,
      });
      onlineManager.setOnline(false);
      await renderWithCache();

      expect(await screen.findByText(describeOfflineBanner("17:50"))).toBeOnTheScreen();
    });

    it("should show the banner and keep the content when the phone goes offline after loading", async () => {
      trainBackend.sessions = [loggedSession];
      await renderTrain();
      await screen.findByRole("heading", { name: TRAIN_NO_ROUTINE.title });
      expect(screen.queryByText(TRAIN_OFFLINE_TITLE)).not.toBeOnTheScreen();

      await act(() => {
        onlineManager.setOnline(false);
      });

      expect(screen.getByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: TRAIN_NO_ROUTINE.title })).toBeOnTheScreen();
    });

    it("should disable the buttons that start a session, and leave the others", async () => {
      seedCache({ zone: SAVED_AT, routine: SAVED_AT, session: SAVED_AT });
      onlineManager.setOnline(false);
      await renderWithCache(allHandlers());

      expect(
        await screen.findByRole("button", { name: TRAIN_FIRST_TIME.logAction }),
      ).toBeDisabled();
      expect(screen.getByRole("button", { name: TRAIN_FIRST_TIME.goalAction })).toBeEnabled();
    });

    it("should say nothing is saved yet, over the skeleton, when nothing is cached", async () => {
      onlineManager.setOnline(false);
      await renderTrain();

      expect(await screen.findByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_OFFLINE_NOTHING_SAVED)).toBeOnTheScreen();
      expect(await screen.findByRole("status", { name: TRAIN_LOADING_NAME })).toBeOnTheScreen();
    });
  });

  describe("with a stored goal and no routine", () => {
    it("should draw Your goal is set with no Build my routine when the screen is given no notices to tell a failure with", async () => {
      diaryBackend.trainingGoals = [{ ...storedGoalRow, days_per_week: 3, session_minutes: 45 }];
      await renderTrain({ onLogSession: jest.fn(), onCreateRoutine: jest.fn() });

      expect(await screen.findByRole("heading", { name: "Your goal is set" })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
      expect(screen.getByRole("button", { name: TRAIN_FIRST_TIME.logAction })).toBeOnTheScreen();
    });

    it("should keep the shipped No routine yet card, with its two buttons side by side, when no goal is stored", async () => {
      trainBackend.sessions = [loggedSession];
      await renderTrain(allHandlers());

      expect(
        await screen.findByRole("heading", { name: TRAIN_NO_ROUTINE.title }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
      expect(screen.getByRole("button", { name: TRAIN_NO_ROUTINE.createAction })).toBeOnTheScreen();
    });
  });

  describe("the terms gate", () => {
    it("should make no training or profile read while the terms are not accepted", async () => {
      diaryBackend.terms = { terms_accepted_at: null, terms_version: null };
      await renderTrain();
      await screen.findByRole("status", { name: TRAIN_LOADING_NAME });
      await act(async () => {
        await Promise.resolve();
      });

      expect(trainRequestsTo("routines")).toBe(0);
      expect(trainRequestsTo("workout_sessions")).toBe(0);
      expect(
        diaryBackend.requests.filter((request) => request.search.includes("timezone")),
      ).toHaveLength(0);
    });
  });
});
