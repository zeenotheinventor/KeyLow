import { KeyLowProvider } from "@keylow/api-client";
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { setUpTests } from "react-native-reanimated";

import { TrainScreen } from "../components/TrainScreen";
import { ThemeProvider } from "../lib/theme";
import { buildFake, holdAnswer, resetBuildFake } from "./support/buildRoutineFake";
import { diaryBackend, createDiaryQueryClient } from "./support/diaryBackend";
import { compileKitStyles } from "./support/kitStyles";
import { registerAppStyles } from "./support/nativeWindStyles";
import { pressTwiceInTheSameMoment } from "./support/sameTickPress";
import {
  loggedSession,
  resetTrainBackend,
  trainBackend,
  trainClient,
} from "./support/trainBackend";
import { storedGoalRow } from "./support/trainingGoalsRead";

import type { TrainScreenProps } from "../components/TrainScreen";
import type { BuildOutcome, SuggestionCardState } from "@keylow/api-client";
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
// 17:55 in London on Thursday 15 October 2026, which is BST.
jest.mock("../lib/useNow", () => ({ useNow: () => new Date("2026-10-15T16:55:00Z") }));
// The shared suggestion hook is tested in api-client. Here it is the state the screen is given.
let mockSuggestionState: SuggestionCardState = { status: "hidden" };
jest.mock("@keylow/api-client", () => ({
  ...jest
    .requireActual<typeof import("./support/buildRoutineFake")>("./support/buildRoutineFake")
    .apiClientWithBuildFake(),
  useSuggestionCard: () => mockSuggestionState,
}));

setUpTests();

// The boards' invented person: 3 days a week, 45 minutes a session.
const boardGoalRow = { ...storedGoalRow, days_per_week: 3, session_minutes: 45 };

let queryClient: QueryClient;

const notices = { onFailure: jest.fn<undefined, [{ message: string; retry: () => void }]>() };
const suggestionNotices = { onAccepted: jest.fn(), onFailure: jest.fn(), onStart: jest.fn() };

async function renderTrain(props: TrainScreenProps = {}) {
  queryClient = createDiaryQueryClient();
  const handlers: TrainScreenProps = {
    routineNotices: notices,
    onLogSession: jest.fn(),
    onCreateRoutine: jest.fn(),
    onChangeAnswers: jest.fn(),
    onOpenRoutines: jest.fn(),
    ...props,
  };
  const view = await render(
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={trainClient} queryClient={queryClient}>
        <TrainScreen {...handlers} />
      </KeyLowProvider>
    </ThemeProvider>,
  );
  return { ...view, handlers };
}

const button = (name: string) => screen.getByRole("button", { name });
const noButton = (name: string) => screen.queryByRole("button", { name });

describe("the Train home for a goal with no routine", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/TrainScreen", "app"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetTrainBackend();
    resetBuildFake();
    notices.onFailure.mockClear();
    mockSuggestionState = { status: "hidden" };
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
    await act(() => {
      onlineManager.setOnline(true);
    });
    queryClient.clear();
  });

  describe("which card it shows", () => {
    it("should show the first visit card with Set your goal when no goal is stored and nothing was logged", async () => {
      await renderTrain({ onSetGoal: jest.fn() });

      expect(await screen.findByRole("heading", { name: "Train with Ki-Lo" })).toBeOnTheScreen();
      expect(button("Set your goal")).toBeOnTheScreen();
      expect(noButton("Build my routine")).toBeNull();
      expect(noButton("Routines")).toBeNull();
    });

    it("should show Your goal is set, with the days and minutes, when a goal is stored and nothing was logged", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain({ onSetGoal: jest.fn() });

      expect(await screen.findByRole("heading", { name: "Your goal is set" })).toBeOnTheScreen();
      expect(
        screen.getByText(
          "Ki-Lo can build your week from your answers: 3 days, about 45 minutes each. You can change it afterwards.",
        ),
      ).toBeOnTheScreen();
      expect(button("Build my routine")).toBeOnTheScreen();
      expect(button("Log a session")).toBeOnTheScreen();
      expect(button("Create my own routine")).toBeOnTheScreen();
      expect(screen.queryByText("Set your goal")).toBeNull();
      expect(noButton("Set your goal")).toBeNull();
    });

    it("should keep the Routines button and draw no body map card for a stored goal with nothing logged", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });

      expect(button("Routines")).toBeOnTheScreen();
      expect(noButton("Show projected")).toBeNull();
    });

    it("should read one day as 1 day", async () => {
      diaryBackend.trainingGoals = [{ ...boardGoalRow, days_per_week: 1 }];
      await renderTrain();

      expect(
        await screen.findByText(
          "Ki-Lo can build your week from your answers: 1 day, about 45 minutes each. You can change it afterwards.",
        ),
      ).toBeOnTheScreen();
    });

    it("should show No routine yet as it ships when sessions were logged and no goal is stored", async () => {
      trainBackend.sessions = [loggedSession];
      await renderTrain({ onSetGoal: jest.fn() });

      expect(await screen.findByRole("heading", { name: "No routine yet" })).toBeOnTheScreen();
      expect(button("Create routine")).toBeOnTheScreen();
      expect(button("Log a session anyway")).toBeOnTheScreen();
      expect(noButton("Build my routine")).toBeNull();
      expect(button("Show projected")).toBeOnTheScreen();
    });

    it("should add Build my routine to No routine yet, one button to a line, when a goal is stored", async () => {
      trainBackend.sessions = [loggedSession];
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain({ onSetGoal: jest.fn() });

      expect(await screen.findByRole("heading", { name: "No routine yet" })).toBeOnTheScreen();
      expect(button("Build my routine")).toBeOnTheScreen();
      expect(button("Create routine")).toBeOnTheScreen();
      expect(button("Log a session anyway")).toBeOnTheScreen();
      expect(button("Show projected")).toBeOnTheScreen();
      expect(button("Routines")).toBeOnTheScreen();
      expect(noButton("Set your goal")).toBeNull();
    });

    it("should not draw Set your goal on the suggestion card while a goal is stored", async () => {
      trainBackend.sessions = [loggedSession];
      diaryBackend.trainingGoals = [boardGoalRow];
      mockSuggestionState = { status: "no_goal" };
      await renderTrain({ onSetGoal: jest.fn(), suggestionNotices });
      await screen.findByRole("heading", { name: "No routine yet" });

      expect(screen.queryByText("Set your goal")).toBeNull();
      expect(noButton("Set your goal")).toBeNull();
    });

    it("should still draw Set your goal on the suggestion card when no goal is stored", async () => {
      trainBackend.sessions = [loggedSession];
      mockSuggestionState = { status: "no_goal" };
      await renderTrain({ onSetGoal: jest.fn(), suggestionNotices });
      await screen.findByRole("heading", { name: "No routine yet" });

      expect(button("Set your goal")).toBeOnTheScreen();
    });
  });

  describe("building", () => {
    it("should show the busy button named Building your routine and dim the other two", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      const building = holdAnswer<BuildOutcome>();
      buildFake.build.mockReturnValue(building.promise);
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });

      await userEvent.setup().press(button("Build my routine"));

      expect(await screen.findByRole("button", { name: "Building your routine" })).toBeBusy();
      expect(noButton("Build my routine")).toBeNull();
      expect(button("Log a session")).toBeDisabled();
      expect(button("Create my own routine")).toBeDisabled();
      building.settle({ kind: "failed" });
      await waitFor(() => {
        expect(button("Build my routine")).toBeEnabled();
      });
    });

    it("should build once when Build my routine is pressed twice in the same moment", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      const building = holdAnswer<BuildOutcome>();
      buildFake.build.mockReturnValue(building.promise);
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });

      await pressTwiceInTheSameMoment(button("Build my routine"));
      building.settle({ kind: "failed" });

      await waitFor(() => {
        expect(notices.onFailure).toHaveBeenCalledTimes(1);
      });
      expect(buildFake.build).toHaveBeenCalledTimes(1);
    });

    it("should dim the other two buttons of No routine yet while it builds", async () => {
      trainBackend.sessions = [loggedSession];
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockReturnValue(holdAnswer<BuildOutcome>().promise);
      await renderTrain();
      await screen.findByRole("heading", { name: "No routine yet" });

      await userEvent.setup().press(button("Build my routine"));

      expect(await screen.findByRole("button", { name: "Building your routine" })).toBeBusy();
      expect(button("Create routine")).toBeDisabled();
      expect(button("Log a session anyway")).toBeDisabled();
    });
  });

  describe("offline", () => {
    it("should dim Build my routine with the line under it, keep Create my own routine and dim Log a session", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });

      await act(() => {
        onlineManager.setOnline(false);
      });

      expect(button("Build my routine")).toBeDisabled();
      expect(screen.getByText("Building your routine needs a connection.")).toBeOnTheScreen();
      expect(button("Log a session")).toBeDisabled();
      expect(button("Create my own routine")).toBeEnabled();
      expect(screen.getByText("You're offline")).toBeOnTheScreen();
    });

    it("should recover when the connection returns, with no reload", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      await act(() => {
        onlineManager.setOnline(false);
      });
      expect(button("Build my routine")).toBeDisabled();

      await act(() => {
        onlineManager.setOnline(true);
      });

      expect(button("Build my routine")).toBeEnabled();
      expect(button("Log a session")).toBeEnabled();
      expect(screen.queryByText("Building your routine needs a connection.")).toBeNull();
      expect(screen.queryByText("You're offline")).toBeNull();
    });

    it("should dim Build my routine on No routine yet with the same line and keep Create routine", async () => {
      trainBackend.sessions = [loggedSession];
      diaryBackend.trainingGoals = [boardGoalRow];
      await renderTrain();
      await screen.findByRole("heading", { name: "No routine yet" });

      await act(() => {
        onlineManager.setOnline(false);
      });

      expect(button("Build my routine")).toBeDisabled();
      expect(screen.getByText("Building your routine needs a connection.")).toBeOnTheScreen();
      expect(button("Create routine")).toBeEnabled();
      expect(button("Log a session anyway")).toBeDisabled();
    });
  });

  describe("a build that did not go through", () => {
    it.each<[string, BuildOutcome]>([
      ["failed", { kind: "failed" }],
      ["no_goal", { kind: "no_goal" }],
      ["offline", { kind: "offline" }],
    ])(
      "should say nothing changed, with Try again, when the build answers %s",
      async (_name, outcome) => {
        diaryBackend.trainingGoals = [boardGoalRow];
        buildFake.build.mockResolvedValue(outcome);
        await renderTrain();
        await screen.findByRole("heading", { name: "Your goal is set" });

        await userEvent.setup().press(button("Build my routine"));

        await waitFor(() => {
          expect(notices.onFailure).toHaveBeenCalledTimes(1);
        });
        expect(notices.onFailure.mock.calls[0]?.[0].message).toBe(
          "Your routine was not built, nothing changed",
        );
        expect(screen.getByRole("heading", { name: "Your goal is set" })).toBeOnTheScreen();
        expect(button("Build my routine")).toBeEnabled();
      },
    );

    it("should build again from Try again, once even when it is pressed twice", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValueOnce({ kind: "failed" });
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      await userEvent.setup().press(button("Build my routine"));
      await waitFor(() => {
        expect(notices.onFailure).toHaveBeenCalledTimes(1);
      });
      const retry = notices.onFailure.mock.calls[0]?.[0].retry;
      if (retry === undefined) {
        throw new Error("The failure was not reported");
      }
      const building = holdAnswer<BuildOutcome>();
      buildFake.build.mockReturnValue(building.promise);

      await act(() => {
        retry();
        retry();
      });
      building.settle({ kind: "cannot_build", refusal: { reason: "no_equipment" } });

      expect(buildFake.build).toHaveBeenCalledTimes(2);
      expect(
        await screen.findByRole("heading", { name: "Ki-Lo cannot make a week from your answers" }),
      ).toBeOnTheScreen();
    });
  });

  describe("a build the answers cannot make", () => {
    const refused: BuildOutcome = { kind: "cannot_build", refusal: { reason: "no_equipment" } };

    it("should show the cannot build card only after Build my routine is pressed and refused", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValue(refused);
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      expect(
        screen.queryByRole("heading", { name: "Ki-Lo cannot make a week from your answers" }),
      ).toBeNull();

      await userEvent.setup().press(button("Build my routine"));

      expect(
        await screen.findByRole("heading", { name: "Ki-Lo cannot make a week from your answers" }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "Your goal is set" })).toBeNull();
    });

    it("should raise the two sentences as an alert and show no reason and no Try again", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValue(refused);
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });

      await userEvent.setup().press(button("Build my routine"));

      expect(
        await screen.findByRole("alert", {
          name: "There are too few exercises for the equipment you picked. Your goal is saved.",
        }),
      ).toBeOnTheScreen();
      expect(noButton("Try again")).toBeNull();
      expect(noButton("Build my routine")).toBeNull();
      expect(notices.onFailure).not.toHaveBeenCalled();
    });

    it("should offer Change my answers, Create my own routine and Log a session, each doing its work", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValue(refused);
      const { handlers } = await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      const user = userEvent.setup();
      await user.press(button("Build my routine"));
      await screen.findByRole("heading", { name: "Ki-Lo cannot make a week from your answers" });

      await user.press(button("Change my answers"));
      await user.press(button("Create my own routine"));
      await user.press(button("Log a session"));

      expect(handlers.onChangeAnswers).toHaveBeenCalledTimes(1);
      expect(handlers.onCreateRoutine).toHaveBeenCalledTimes(1);
      expect(handlers.onLogSession).toHaveBeenCalledWith({
        routineDayId: null,
        timeZone: "Europe/London",
      });
    });

    it("should go back to Your goal is set when the Train tab loses focus", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValue(refused);
      const { rerender, handlers } = await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      await userEvent.setup().press(button("Build my routine"));
      await screen.findByRole("heading", { name: "Ki-Lo cannot make a week from your answers" });

      await rerender(
        <ThemeProvider fixedPreference="dark">
          <KeyLowProvider client={trainClient} queryClient={queryClient}>
            <TrainScreen {...handlers} isFocused={false} />
          </KeyLowProvider>
        </ThemeProvider>,
      );

      expect(await screen.findByRole("heading", { name: "Your goal is set" })).toBeOnTheScreen();
    });

    it("should draw Change my answers as a new button, not the busy Build my routine button reused", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      const building = holdAnswer<BuildOutcome>();
      buildFake.build.mockReturnValue(building.promise);
      await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      await userEvent.setup().press(button("Build my routine"));
      const busyButton = await screen.findByRole("button", { name: "Building your routine" });

      await act(() => {
        building.settle(refused);
      });
      const changeButton = await screen.findByRole("button", { name: "Change my answers" });

      // A reused native view keeps the busy state it was given, which Android reads out in place of the label.
      expect(changeButton).not.toBe(busyButton);
    });

    it("should draw the same card in place of No routine yet", async () => {
      trainBackend.sessions = [loggedSession];
      diaryBackend.trainingGoals = [boardGoalRow];
      buildFake.build.mockResolvedValue(refused);
      await renderTrain();
      await screen.findByRole("heading", { name: "No routine yet" });

      await userEvent.setup().press(button("Build my routine"));

      expect(
        await screen.findByRole("heading", { name: "Ki-Lo cannot make a week from your answers" }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "No routine yet" })).toBeNull();
      expect(button("Log a session")).toBeOnTheScreen();
      expect(button("Show projected")).toBeOnTheScreen();
    });
  });

  describe("the buttons that start something", () => {
    it("should start a free session from Log a session and open the editor from Create my own routine", async () => {
      diaryBackend.trainingGoals = [boardGoalRow];
      const { handlers } = await renderTrain();
      await screen.findByRole("heading", { name: "Your goal is set" });
      const user = userEvent.setup();

      await user.press(button("Log a session"));
      await user.press(button("Create my own routine"));

      expect(handlers.onLogSession).toHaveBeenCalledWith({
        routineDayId: null,
        timeZone: "Europe/London",
      });
      expect(handlers.onCreateRoutine).toHaveBeenCalledTimes(1);
    });
  });
});
