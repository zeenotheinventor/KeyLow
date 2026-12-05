import {
  GOAL_ERRORS,
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SUMMARY,
  GOAL_SUMMARY_BUILD,
  RETRY_LABEL,
  TRAIN_OFFLINE_TITLE,
} from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, within } from "@testing-library/react-native";
import { useEffect as useReactEffect } from "react";
import { Text } from "react-native";

import GoalSummaryRoute from "../../app/goal/summary";
import {
  GoalDraftProvider,
  GoalRoutineBuildProvider,
  useGoalDraft,
} from "../../components/GoalQuestionnaire";
import { ToastProvider } from "../../components/ui";
import { resetBodyFigureForTests } from "../../lib/bodyFigure/testing";
import { goalQuestionPathOf, goalRoutinePath } from "../../lib/goalRoutes";
import { newRoutinePath, trainPath } from "../../lib/routineRoutes";
import { ThemeProvider } from "../../lib/theme";
import { pressAndroidBackButton, spyOnAndroidBackButton } from "../support/androidBackButton";
import { buildRoutineFake, resetBuildRoutineFake } from "../support/buildRoutineFromGoalFake";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { pressTwiceInTheSameMoment } from "../support/sameTickPress";

import type { GoalDraftAnswers } from "../../components/GoalQuestionnaire";
import type { ActiveRoutine } from "@keylow/api-client";
import type { GoalAnswers } from "@keylow/core/training";
import type { ReactNode, useState } from "react";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
  },
}));
jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

const mockSave = jest.fn<Promise<unknown>, [GoalAnswers]>();
let mockRoutine: ActiveRoutine | null = null;
let mockRoutineStatus: "ready" | "pending" | "error" = "ready";
jest.mock("@keylow/api-client", () => {
  const { useState: useStateHook } = jest.requireActual<{ useState: typeof useState }>("react");
  return {
    useActiveRoutine: () =>
      mockRoutineStatus === "ready"
        ? { data: mockRoutine, isPending: false, isError: false }
        : {
            data: undefined,
            isPending: mockRoutineStatus === "pending",
            isError: mockRoutineStatus === "error",
          },
    useSaveTrainingGoals: () => {
      const [isPending, setIsPending] = useStateHook(false);
      return {
        isPending,
        mutateAsync: async (answers: GoalAnswers) => {
          setIsPending(true);
          try {
            return await mockSave(answers);
          } finally {
            setIsPending(false);
          }
        },
      };
    },
    useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
      "../support/buildRoutineFromGoalFake",
    ).useBuildRoutineFromGoalMock,
  };
});

// The board's invented person: look better, V-taper and glutes, 3 days a week, 45 minutes, full gym, intermediate.
const boardAnswers: GoalAnswers = {
  goal: "aesthetic",
  focus: ["v_taper", "glutes"],
  days_per_week: 3,
  session_minutes: 45,
  equipment: [
    "barbell",
    "dumbbell",
    "kettlebell",
    "cable",
    "machine",
    "smith_machine",
    "ez_bar",
    "band",
    "bodyweight",
  ],
  experience: "intermediate",
};

const answersLineOf = (days: string, kit: string) =>
  `From your answers: look better, V-taper and glutes, ${days}, 45 minutes, ${kit}, intermediate.`;

// An active routine, whose one exercise works nothing, so only the footer is what it changes.
const activeRoutine: ActiveRoutine = {
  id: "routine-active",
  name: "Home dumbbells",
  activatedAt: null,
  days: [{ id: "day", name: "Day", position: 0, weekday: null, exercises: [] }],
};

// Gives the answers once the flow is open, as the questions do, so the draft differs from the one the flow
// opened with.
function Answering({ answers, children }: { answers: GoalDraftAnswers; children: ReactNode }) {
  const { answer } = useGoalDraft();
  useReactEffect(() => {
    answer(answers);
  }, [answer, answers]);

  return children;
}

function ChangesProbe() {
  const { hasChanges } = useGoalDraft();

  return (
    <Text>
      {hasChanges ? "answers differ from the stored goal" : "answers are the stored goal"}
    </Text>
  );
}

const summaryTree = (answers: GoalDraftAnswers, openedWith?: GoalDraftAnswers) => (
  <ThemeProvider fixedPreference="dark">
    <ToastProvider>
      <GoalDraftProvider initialAnswers={openedWith}>
        <GoalRoutineBuildProvider>
          <Answering answers={answers}>
            <GoalSummaryRoute />
          </Answering>
          <ChangesProbe />
        </GoalRoutineBuildProvider>
      </GoalDraftProvider>
    </ToastProvider>
  </ThemeProvider>
);

// A first goal: nothing stored, so every answer is a change.
const renderFirstGoal = async () => render(summaryTree(boardAnswers));
// A stored goal opened again: the answers are those the flow opened with.
const renderStoredGoal = async () => render(summaryTree({}, boardAnswers));
// A stored goal with the days changed to 4.
const renderChangedGoal = async () => render(summaryTree({ days_per_week: 4 }, boardAnswers));

// The six questions in the flow's stack, each the one `[step]` route with its number as the param.
const questionRouteNames = Array.from({ length: 6 }, () => "[step]");

const saveAndBuildButton = () =>
  screen.getByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction });
const buildButton = () => screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine });

function deferred<Value>() {
  let settle: (value: Value) => void = () => undefined;
  const promise = new Promise<Value>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe("Your priorities for a person with no active routine", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/GoalQuestionnaire"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetBodyFigureForTests();
    resetBuildRoutineFake();
    spyOnAndroidBackButton();
    mockSave.mockReset();
    mockSave.mockResolvedValue({});
    mockRoutine = null;
    mockRoutineStatus = "ready";
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  describe("which footer it draws", () => {
    it("should draw the caption and Save goal and build my routine for a first goal with no routine", async () => {
      await renderFirstGoal();

      expect(screen.getByText(GOAL_SUMMARY_BUILD.caption)).toBeOnTheScreen();
      expect(saveAndBuildButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: GOAL_SUMMARY.saveAction })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
    });

    it("should draw the same footer for changed answers with no routine, with the 4 days in the answers line", async () => {
      await renderChangedGoal();

      expect(screen.getByText(answersLineOf("4 days a week", "full gym"))).toBeOnTheScreen();
      expect(screen.getByText(GOAL_SUMMARY_BUILD.caption)).toBeOnTheScreen();
      expect(saveAndBuildButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: GOAL_SUMMARY.saveAction })).not.toBeOnTheScreen();
    });

    it("should draw the caption and Build my routine for the stored goal with no routine", async () => {
      await renderStoredGoal();

      expect(screen.getByText(answersLineOf("3 days a week", "full gym"))).toBeOnTheScreen();
      expect(screen.getByText(GOAL_SUMMARY_BUILD.caption)).toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: GOAL_SUMMARY.saveAction })).not.toBeOnTheScreen();
    });

    it("should draw only Save goal for changed answers when a routine is active", async () => {
      mockRoutine = activeRoutine;
      await renderChangedGoal();

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.saveAction })).toBeEnabled();
      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
    });

    it("should draw Done and Build a routine from this goal, and no caption, for the stored goal when a routine is active", async () => {
      mockRoutine = activeRoutine;
      await renderStoredGoal();

      // KEY-1152 gave this row its two buttons, which goalSummaryWithRoutine covers in full.
      expect(screen.getAllByRole("button")).toHaveLength(3);
      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Done" })).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: "Build a routine from this goal" }),
      ).toBeOnTheScreen();
      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
    });

    it("should draw only Save goal for changed answers while the routine is still being read", async () => {
      mockRoutineStatus = "pending";
      await renderChangedGoal();

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.saveAction })).toBeEnabled();
      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
    });

    it("should draw no footer for the stored goal while the routine is still being read", async () => {
      mockRoutineStatus = "pending";
      await renderStoredGoal();

      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
    });

    it("should draw only Save goal for changed answers when the routine could not be read", async () => {
      mockRoutineStatus = "error";
      await renderChangedGoal();

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.saveAction })).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
    });

    it("should draw no footer for the stored goal when the routine could not be read", async () => {
      mockRoutineStatus = "error";
      await renderStoredGoal();

      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
    });

    it("should never build when the read of the routine is pending or failed", async () => {
      mockRoutineStatus = "pending";
      await renderChangedGoal();
      await cleanup();
      mockRoutineStatus = "error";
      await renderChangedGoal();

      expect(buildRoutineFake.build).not.toHaveBeenCalled();
    });
  });

  describe("goals.summary · first-goal, then saving", () => {
    it("should save the answers, restart the draft from them, and then build once", async () => {
      const user = userEvent.setup();
      await renderFirstGoal();
      expect(screen.getByText("answers differ from the stored goal")).toBeOnTheScreen();

      await user.press(saveAndBuildButton());

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(mockSave).toHaveBeenCalledWith(boardAnswers);
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(screen.getByText("answers are the stored goal")).toBeOnTheScreen();
    });

    it("should show the button busy and named by the saving words while the goal saves", async () => {
      const saving = deferred<unknown>();
      mockSave.mockReturnValue(saving.promise);
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      const busy = await screen.findByRole("button", {
        name: GOAL_SUMMARY_BUILD.savingName,
        busy: true,
      });
      expect(busy).toBeBusy();
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      await act(() => {
        saving.settle({});
      });
    });

    it("should keep the button busy while the routine builds, and take no second press", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(
        await screen.findByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true }),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
      await act(() => {
        building.settle({ kind: "failed" });
      });
    });

    it("should dim the header back and say it is disabled while saving", async () => {
      const saving = deferred<unknown>();
      mockSave.mockReturnValue(saving.promise);
      const user = userEvent.setup();
      await renderFirstGoal();
      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeEnabled();

      await user.press(saveAndBuildButton());

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeDisabled();
      await user.press(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel }));
      expect(routerMock.back).not.toHaveBeenCalled();
      await act(() => {
        saving.settle({});
      });
    });

    it("should leave the Android back button doing nothing while saving", async () => {
      const saving = deferred<unknown>();
      mockSave.mockReturnValue(saving.promise);
      const user = userEvent.setup();
      await renderFirstGoal();
      expect(await pressAndroidBackButton()).toBe(false);

      await user.press(saveAndBuildButton());

      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.back).not.toHaveBeenCalled();
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      await act(() => {
        saving.settle({});
      });
    });

    it("should leave the Android back button alone once the routine screen is in front, so the editor gets it", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderFirstGoal();
      await user.press(saveAndBuildButton());
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
      expect(await pressAndroidBackButton()).toBe(true);

      routerMock.isFocused = false;
      await rerender(summaryTree(boardAnswers));

      expect(await pressAndroidBackButton()).toBe(false);
    });

    it("should save and build once when the button is pressed twice in the same moment", async () => {
      await renderFirstGoal();

      await pressTwiceInTheSameMoment(saveAndBuildButton());

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should show the danger toast and build nothing when the goal does not save, and press again", async () => {
      mockSave.mockRejectedValueOnce(new Error("offline"));
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(await screen.findByText(GOAL_ERRORS.save)).toBeOnTheScreen();
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      expect(routerMock.push).not.toHaveBeenCalled();
      expect(screen.getByText("answers differ from the stored goal")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeEnabled();

      await user.press(saveAndBuildButton());
      expect(mockSave).toHaveBeenCalledTimes(2);
    });
  });

  describe("goals.routine-built, the way into it", () => {
    it("should open the built routine screen once the routine is built", async () => {
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should keep the button busy after the build lands, never ready again under a built routine", async () => {
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(
        screen.getByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true }),
      ).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
    });

    it("should build for the stored goal with Build my routine and save nothing", async () => {
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildButton());

      expect(mockSave).not.toHaveBeenCalled();
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should build once when Build my routine is pressed twice in the same moment", async () => {
      await renderStoredGoal();

      await pressTwiceInTheSameMoment(buildButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should show the button busy while Build my routine builds, named by the saving words", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildButton());

      expect(
        await screen.findByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true }),
      ).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeDisabled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
    });
  });

  describe("goals.summary · offline", () => {
    it("should draw the offline banner as a status above the answers line, and dim the button", async () => {
      onlineManager.setOnline(false);
      await renderFirstGoal();

      const banner = screen.getByRole("status");
      expect(within(banner).getByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(within(banner).getByText(GOAL_SUMMARY_BUILD.offlineBody)).toBeOnTheScreen();
      expect(saveAndBuildButton()).toBeDisabled();
      const words =
        screen.root
          ?.queryAll((node) => node.type === "Text")
          .map((node) => String(node.props.children)) ?? [];
      expect(words.indexOf(TRAIN_OFFLINE_TITLE)).toBeLessThan(
        words.indexOf(answersLineOf("3 days a week", "full gym")),
      );
    });

    it("should still go back while offline", async () => {
      onlineManager.setOnline(false);
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel }));

      expect(routerMock.back).toHaveBeenCalledTimes(1);
    });

    it("should dim Build my routine under the banner for the stored goal", async () => {
      onlineManager.setOnline(false);
      await renderStoredGoal();

      expect(screen.getByRole("status")).toBeOnTheScreen();
      expect(buildButton()).toBeDisabled();
    });

    it("should build nothing when the dimmed button is pressed", async () => {
      onlineManager.setOnline(false);
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(mockSave).not.toHaveBeenCalled();
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
    });

    it("should lose the banner and work again when the connection returns, with no reload", async () => {
      onlineManager.setOnline(false);
      const user = userEvent.setup();
      await renderFirstGoal();
      expect(screen.getByRole("status")).toBeOnTheScreen();

      await act(() => {
        onlineManager.setOnline(true);
      });

      expect(screen.queryByRole("status")).not.toBeOnTheScreen();
      expect(saveAndBuildButton()).toBeEnabled();
      await user.press(saveAndBuildButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should draw no offline banner for Save goal when a routine is active", async () => {
      mockRoutine = activeRoutine;
      onlineManager.setOnline(false);
      await renderChangedGoal();

      expect(screen.queryByRole("status")).not.toBeOnTheScreen();
      expect(screen.getByRole("button", { name: GOAL_SUMMARY.saveAction })).toBeEnabled();
    });
  });

  describe("goals.summary · build-failed", () => {
    const failures = [
      ["failed", { kind: "failed" }],
      ["no goal", { kind: "no_goal" }],
      ["offline since the save", { kind: "offline" }],
    ] as const;

    it.each(failures)(
      "should draw the error banner as an alert, with Try again and Not now, when the build is %s",
      async (_name, outcome) => {
        buildRoutineFake.build.mockResolvedValue(outcome);
        const user = userEvent.setup();
        await renderFirstGoal();

        await user.press(saveAndBuildButton());

        const alert = screen.getByRole("alert");
        expect(within(alert).getByText(GOAL_SUMMARY_BUILD.buildFailedTitle)).toBeOnTheScreen();
        expect(within(alert).getByText(GOAL_SUMMARY_BUILD.buildFailedBody)).toBeOnTheScreen();
        expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
        expect(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.notNow })).toBeEnabled();
        expect(routerMock.push).not.toHaveBeenCalled();
      },
    );

    it("should draw no caption and no ready Save goal and build my routine under the banner", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_SUMMARY_BUILD.saveAndBuildAction }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: GOAL_SUMMARY.saveAction })).not.toBeOnTheScreen();
    });

    it("should build again without saving the goal a second time when Try again is pressed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(screen.getByRole("button", { name: RETRY_LABEL }));

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should keep the banner and show the button busy while Try again builds", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());
      const retrying = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValueOnce(retrying.promise);

      await user.press(screen.getByRole("button", { name: RETRY_LABEL }));

      expect(screen.getByRole("alert")).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true }),
      ).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
      await act(() => {
        retrying.settle({ kind: "failed" });
      });
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
    });

    it("should build once when Try again is pressed twice in the same moment", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await pressTwiceInTheSameMoment(screen.getByRole("button", { name: RETRY_LABEL }));

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
    });

    it("should leave the flow when Not now is pressed", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.notNow }));

      expect(routerMock.dismissTo).toHaveBeenCalledTimes(1);
      expect(routerMock.dismissTo).toHaveBeenCalledWith(trainPath());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
    });

    it("should replace the flow with the Train tab on Not now when nothing is under it", async () => {
      routerMock.parentCanGoBack.mockReturnValue(false);
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.notNow }));

      expect(routerMock.replace).toHaveBeenCalledWith(trainPath());
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
    });

    it("should go back to the questions with the goal stored when the back control is pressed", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeEnabled();
      await user.press(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel }));

      expect(routerMock.back).toHaveBeenCalledTimes(1);
      expect(screen.getByText("answers are the stored goal")).toBeOnTheScreen();
    });

    it("should draw the same banner and buttons when Build my routine fails for the stored goal", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildButton());

      expect(
        within(screen.getByRole("alert")).getByText(GOAL_SUMMARY_BUILD.buildFailedTitle),
      ).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
      expect(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.notNow })).toBeEnabled();
    });

    it("should treat a build that throws as a failed build, so the screen is never left busy", async () => {
      buildRoutineFake.build.mockRejectedValue(new Error("unexpected"));
      const user = userEvent.setup();
      await renderFirstGoal();

      await user.press(saveAndBuildButton());

      expect(screen.getByRole("alert")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
    });

    it("should draw each button as a new view, so a busy state is not carried over to the next button", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = userEvent.setup();
      await renderFirstGoal();
      const ready = saveAndBuildButton();
      const pending = deferred<unknown>();
      mockSave.mockReturnValueOnce(pending.promise);
      await user.press(ready);
      const busy = screen.getByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true });

      await act(() => {
        pending.settle({});
      });

      const retry = screen.getByRole("button", { name: RETRY_LABEL });
      expect(busy).not.toBe(ready);
      expect(retry).not.toBe(busy);
      expect(retry).not.toBeBusy();
    });
  });

  describe("goals.summary · cannot-build", () => {
    const refusals = [
      ["no equipment", { reason: "no_equipment" }],
      ["no exercises", { reason: "no_exercises" }],
      ["a day without exercises", { reason: "day_without_exercises", dayIndex: 1, kind: "lower" }],
      ["an invalid draft", { reason: "draft_invalid", problems: [] }],
    ] as const;

    it.each(refusals)(
      "should draw the same review banner as an alert, and the same two buttons, for %s",
      async (_name, refusal) => {
        buildRoutineFake.build.mockResolvedValue({ kind: "cannot_build", refusal });
        const user = userEvent.setup();
        await renderFirstGoal();

        await user.press(saveAndBuildButton());

        const alert = screen.getByRole("alert");
        expect(within(alert).getByText(GOAL_SUMMARY_BUILD.cannotBuildTitle)).toBeOnTheScreen();
        expect(within(alert).getByText(GOAL_ROUTINE_CANNOT_BUILD_BODY)).toBeOnTheScreen();
        expect(
          screen.queryByText(/no_equipment|no_exercises|day_without|draft_invalid/),
        ).not.toBeOnTheScreen();
        expect(
          screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }),
        ).toBeEnabled();
        expect(
          screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.createMyOwnRoutine }),
        ).toBeEnabled();
        expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
        expect(
          screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.notNow }),
        ).not.toBeOnTheScreen();
      },
    );

    it("should draw the same banner when Build my routine is refused for the stored goal", async () => {
      buildRoutineFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildButton());

      expect(
        within(screen.getByRole("alert")).getByText(GOAL_SUMMARY_BUILD.cannotBuildTitle),
      ).toBeOnTheScreen();
    });

    it("should go back to What can you use? in the flow's stack when Change my answers is pressed", async () => {
      // The Goal screen, the six questions and then Your priorities, so What can you use? is the question 5 and the sixth route.
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary"];
      routerMock.stackRouteParams = [
        undefined,
        ...questionRouteNames.map((_name, position) => ({ step: String(position + 1) })),
        undefined,
      ];
      buildRoutineFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }));

      // Your priorities and the question 6 are popped, so What can you use? (the question 5) is in front.
      expect(routerMock.dismiss).toHaveBeenCalledTimes(1);
      expect(routerMock.dismiss).toHaveBeenCalledWith(2);
      expect(routerMock.push).not.toHaveBeenCalledWith(goalQuestionPathOf("equipment"));
      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should replace Your priorities with What can you use? when the questions are not in the stack", async () => {
      // After kept answers were restored or a stored goal was opened, the flow starts on Your priorities.
      routerMock.stackRouteNames = ["summary"];
      buildRoutineFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }));

      expect(routerMock.replace).toHaveBeenCalledTimes(1);
      expect(routerMock.replace).toHaveBeenCalledWith(goalQuestionPathOf("equipment"));
      expect(routerMock.dismiss).not.toHaveBeenCalled();
      expect(routerMock.push).not.toHaveBeenCalledWith(goalQuestionPathOf("equipment"));
    });

    it("should open the routine editor on a new routine when Create my own routine is pressed", async () => {
      buildRoutineFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      const user = userEvent.setup();
      await renderFirstGoal();
      await user.press(saveAndBuildButton());

      await user.press(
        screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.createMyOwnRoutine }),
      );

      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(newRoutinePath());
    });
  });
});
