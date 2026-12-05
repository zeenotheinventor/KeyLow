import {
  GOAL_ERRORS,
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SUMMARY,
  GOAL_SUMMARY_BUILD,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_OFFLINE_TITLE,
} from "@keylow/core/copy";
import { MUSCLE_IDS } from "@keylow/core/training";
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
import { goalPath, goalRoutinePath, goalSavedPath } from "../../lib/goalRoutes";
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

// A routine whose one exercise works every muscle, so a read of it changes what the priority rows say.
const wholeBodyRoutine: ActiveRoutine = {
  id: "routine-built",
  name: "Upper lower and full body",
  activatedAt: null,
  days: [
    {
      id: "day",
      name: "Day",
      position: 0,
      weekday: null,
      exercises: [
        {
          id: "planned",
          position: 0,
          exercise_id: "exercise",
          target_sets: 3,
          target_rir: 2,
          exercise: {
            id: "exercise",
            name: "Everything",
            equipment: "cable",
            mechanic: "isolation",
          },
          muscles: MUSCLE_IDS.map((muscle_id) => ({ muscle_id, role: "primary", weight: 1 })),
        },
      ],
    },
  ],
};
// With no routine some muscles get no direct work. The whole body routine trains them, so the line goes.
const hasNoDirectWorkRow = () => screen.queryByText(/get no direct work/) !== null;

// A stored goal opened again: the answers are those the flow opened with.
const renderStoredGoal = async () => render(summaryTree({}, boardAnswers));
// A stored goal with the days changed to 4.
const renderChangedGoal = async () => render(summaryTree({ days_per_week: 4 }, boardAnswers));

// The six questions in the flow's stack, each the one `[step]` route with its number as the param.
const questionRouteNames = Array.from({ length: 6 }, () => "[step]");

function deferred<Value>() {
  let settle: (value: Value) => void = () => undefined;
  const promise = new Promise<Value>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

const doneButton = () => screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.done });
const buildFromGoalButton = () =>
  screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildFromGoal });
const saveGoalButton = () => screen.getByRole("button", { name: GOAL_SUMMARY.saveAction });

describe("Your priorities for a person with an active routine", () => {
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
    mockRoutine = activeRoutine;
    mockRoutineStatus = "ready";
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  describe("the four footer rows", () => {
    it("should draw Done, then Build a routine from this goal, for the stored goal when a routine is active", async () => {
      await renderStoredGoal();

      expect(screen.getByText(answersLineOf("3 days a week", "full gym"))).toBeOnTheScreen();
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(3);
      expect(buttons[1]).toBe(screen.getByRole("button", { name: "Done" }));
      expect(buttons[2]).toBe(
        screen.getByRole("button", { name: "Build a routine from this goal" }),
      );
      expect(buttons[1]).toBeEnabled();
      expect(buttons[2]).toBeEnabled();
      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
    });

    it("should draw only Save goal for changed answers when a routine is active", async () => {
      await renderChangedGoal();

      expect(screen.getByText(answersLineOf("4 days a week", "full gym"))).toBeOnTheScreen();
      expect(saveGoalButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: "Build a routine from this goal" }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText(GOAL_SUMMARY_BUILD.caption)).not.toBeOnTheScreen();
    });

    it("should still draw Build my routine alone for the stored goal when no routine is active", async () => {
      mockRoutine = null;
      await renderStoredGoal();

      expect(screen.getByRole("button", { name: "Build my routine" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: "Build a routine from this goal" }),
      ).not.toBeOnTheScreen();
    });

    it("should still draw Save goal and build my routine for changed answers when no routine is active", async () => {
      mockRoutine = null;
      await renderChangedGoal();

      expect(screen.getByRole("button", { name: "Save goal and build my routine" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
    });

    it.each(["pending", "error"] as const)(
      "should offer neither Done nor a build for the stored goal while the read of the routine is %s",
      async (status) => {
        mockRoutineStatus = status;
        await renderStoredGoal();

        expect(screen.getAllByRole("button")).toHaveLength(1);
        expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
        expect(buildRoutineFake.build).not.toHaveBeenCalled();
      },
    );
  });

  describe("goals.summary · stored-with-routine, Done", () => {
    it("should end the flow back on the Goal screen when the flow was opened from it", async () => {
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary"];
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(doneButton());

      expect(routerMock.dismissTo).toHaveBeenCalledWith(goalPath());
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      expect(mockSave).not.toHaveBeenCalled();
    });

    it("should close the flow where it was opened when there is no Goal screen under it", async () => {
      routerMock.stackRouteNames = ["summary"];
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(doneButton());

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
    });
  });

  describe("goals.summary · stored-with-routine, Build a routine from this goal", () => {
    it("should build once at once, with no confirm and no save, then open the built routine", async () => {
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(mockSave).not.toHaveBeenCalled();
      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should show the button busy under the building words, with Done disabled, and take no second press", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      const busy = await screen.findByRole("button", {
        name: TRAIN_GOAL_NO_ROUTINE.buildingName,
        busy: true,
      });
      expect(busy).toBeBusy();
      expect(doneButton()).toBeDisabled();
      await user.press(doneButton());
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
    });

    it("should consume the Android back button while it builds and give it back when the build settles", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderStoredGoal();
      expect(await pressAndroidBackButton()).toBe(false);

      await user.press(buildFromGoalButton());

      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.back).not.toHaveBeenCalled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
      expect(await pressAndroidBackButton()).toBe(false);
      expect(doneButton()).toBeEnabled();
    });

    it("should dim the header back while it builds", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeDisabled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
    });

    it("should leave the Android back button alone once the built routine is in front", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderStoredGoal();
      await user.press(buildFromGoalButton());
      expect(await pressAndroidBackButton()).toBe(true);

      routerMock.isFocused = false;
      await rerender(summaryTree({}, boardAnswers));

      expect(await pressAndroidBackButton()).toBe(false);
    });

    it("should keep the button busy and Done disabled after the build lands, never ready under the built routine", async () => {
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      expect(
        screen.getByRole("button", { name: TRAIN_GOAL_NO_ROUTINE.buildingName, busy: true }),
      ).toBeOnTheScreen();
      expect(doneButton()).toBeDisabled();
    });

    it("should build once when the button is pressed twice in the same moment", async () => {
      await renderStoredGoal();

      await pressTwiceInTheSameMoment(buildFromGoalButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should draw the busy button as a new view, and the ready one after a failure as not busy", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();
      const ready = buildFromGoalButton();
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReset();
      buildRoutineFake.build.mockReturnValue(building.promise);

      await user.press(ready);
      const busy = screen.getByRole("button", {
        name: TRAIN_GOAL_NO_ROUTINE.buildingName,
        busy: true,
      });
      await act(() => {
        building.settle({ kind: "failed" });
      });

      const again = buildFromGoalButton();
      expect(busy).not.toBe(ready);
      expect(again).not.toBe(busy);
      expect(again).not.toBeBusy();
    });
  });

  describe("a build that does not land", () => {
    const failures = [
      ["failed", { kind: "failed" }],
      ["no goal", { kind: "no_goal" }],
      ["offline since the press", { kind: "offline" }],
    ] as const;

    it.each(failures)(
      "should show the danger toast with Try again and leave the screen as it was when the build is %s",
      async (_name, outcome) => {
        buildRoutineFake.build.mockResolvedValue(outcome);
        const user = userEvent.setup();
        await renderStoredGoal();

        await user.press(buildFromGoalButton());

        expect(await screen.findByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).toBeOnTheScreen();
        expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
        expect(screen.queryByRole("alert")).not.toBeOnTheScreen();
        expect(buildFromGoalButton()).toBeEnabled();
        expect(buildFromGoalButton()).not.toBeBusy();
        expect(doneButton()).toBeEnabled();
        expect(routerMock.push).not.toHaveBeenCalled();
      },
    );

    it("should treat a build that throws as a failed build, so the screen is never left busy", async () => {
      buildRoutineFake.build.mockRejectedValue(new Error("unexpected"));
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      expect(await screen.findByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).toBeOnTheScreen();
      expect(buildFromGoalButton()).toBeEnabled();
      expect(doneButton()).toBeEnabled();
      expect(await pressAndroidBackButton()).toBe(false);
    });

    it("should build again when Try again on the toast is pressed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();
      await user.press(buildFromGoalButton());

      await user.press(await screen.findByRole("button", { name: RETRY_LABEL }));

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should build once when Try again is pressed twice in the same moment", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();
      await user.press(buildFromGoalButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });

      await pressTwiceInTheSameMoment(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
    });

    it("should build nothing when Try again on an older toast is pressed after the footer's build has landed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();
      await user.press(buildFromGoalButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      await user.press(buildFromGoalButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledTimes(1);

      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledTimes(1);
    });

    it("should build nothing when Try again on an older toast is pressed after the week was refused", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderStoredGoal();
      await user.press(buildFromGoalButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      buildRoutineFake.build.mockResolvedValueOnce({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      await user.press(buildFromGoalButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);

      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).not.toHaveBeenCalled();
    });
  });

  describe("a week that cannot be made", () => {
    const refusal = { kind: "cannot_build", refusal: { reason: "no_exercises" } } as const;

    it("should draw the review banner as an alert, with Change my answers and Done and no Try again", async () => {
      buildRoutineFake.build.mockResolvedValue(refusal);
      const user = userEvent.setup();
      await renderStoredGoal();

      await user.press(buildFromGoalButton());

      const alert = screen.getByRole("alert");
      expect(within(alert).getByText(GOAL_SUMMARY_BUILD.cannotBuildTitle)).toBeOnTheScreen();
      expect(within(alert).getByText(GOAL_ROUTINE_CANNOT_BUILD_BODY)).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }),
      ).toBeEnabled();
      expect(doneButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.createMyOwnRoutine }),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildFromGoal }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).not.toBeOnTheScreen();
    });

    it("should go back to What can you use? when Change my answers is pressed, and end the flow on Done", async () => {
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary"];
      routerMock.stackRouteParams = [
        undefined,
        ...questionRouteNames.map((_name, position) => ({ step: String(position + 1) })),
        undefined,
      ];
      buildRoutineFake.build.mockResolvedValue(refusal);
      const user = userEvent.setup();
      await renderStoredGoal();
      await user.press(buildFromGoalButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }));
      expect(routerMock.dismiss).toHaveBeenCalledWith(2);

      await user.press(doneButton());
      expect(routerMock.dismissTo).toHaveBeenCalledWith(goalPath());
    });
  });

  describe("offline", () => {
    it("should draw the offline banner as a status over the content, dim the build and keep Done working", async () => {
      onlineManager.setOnline(false);
      routerMock.stackRouteNames = ["summary"];
      const user = userEvent.setup();
      await renderStoredGoal();

      const status = screen.getByRole("status");
      expect(within(status).getByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(within(status).getByText(TRAIN_GOAL_NO_ROUTINE.offlineLine)).toBeOnTheScreen();
      expect(buildFromGoalButton()).toBeDisabled();
      await user.press(buildFromGoalButton());
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      expect(doneButton()).toBeEnabled();
      await user.press(doneButton());
      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
    });

    it("should lose the banner and work again when the connection returns, with no reload", async () => {
      onlineManager.setOnline(false);
      await renderStoredGoal();
      expect(buildFromGoalButton()).toBeDisabled();

      await act(() => {
        onlineManager.setOnline(true);
      });

      expect(screen.queryByRole("status")).not.toBeOnTheScreen();
      expect(buildFromGoalButton()).toBeEnabled();
    });

    it("should draw no offline banner for Save goal, as it ships", async () => {
      onlineManager.setOnline(false);
      await renderChangedGoal();

      expect(screen.queryByRole("status")).not.toBeOnTheScreen();
      expect(saveGoalButton()).toBeEnabled();
    });
  });

  describe("goals.summary · changed-with-routine, Save goal", () => {
    it("should save the answers once, restart the draft from them and open Goal saved in place of ending the flow", async () => {
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary"];
      const user = userEvent.setup();
      await renderChangedGoal();
      expect(screen.getByText("answers differ from the stored goal")).toBeOnTheScreen();

      await user.press(saveGoalButton());

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(mockSave).toHaveBeenCalledWith({ ...boardAnswers, days_per_week: 4 });
      expect(screen.getByText("answers are the stored goal")).toBeOnTheScreen();
      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(goalSavedPath());
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
    });

    it("should leave the routine alone: nothing is built", async () => {
      const user = userEvent.setup();
      await renderChangedGoal();

      await user.press(saveGoalButton());

      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      expect(buildRoutineFake.undo).not.toHaveBeenCalled();
    });

    it("should keep Save goal busy while Goal saved opens, with no Done and no build under it", async () => {
      const user = userEvent.setup();
      await renderChangedGoal();

      await user.press(saveGoalButton());

      const saving = screen.getByRole("button", { busy: true });
      expect(within(saving).getByText("Save goal")).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: "Build a routine from this goal" }),
      ).not.toBeOnTheScreen();
    });

    it("should save and open Goal saved once when Save goal is pressed twice in the same moment", async () => {
      await renderChangedGoal();

      await pressTwiceInTheSameMoment(saveGoalButton());

      expect(mockSave).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledTimes(1);
    });

    it("should show the danger toast, open nothing and allow another press when the goal does not save", async () => {
      mockSave.mockRejectedValueOnce(new Error("offline"));
      const user = userEvent.setup();
      await renderChangedGoal();

      await user.press(saveGoalButton());

      expect(await screen.findByText(GOAL_ERRORS.save)).toBeOnTheScreen();
      expect(routerMock.push).not.toHaveBeenCalled();
      expect(screen.getByText("answers differ from the stored goal")).toBeOnTheScreen();

      await user.press(saveGoalButton());
      expect(mockSave).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledWith(goalSavedPath());
    });

    it("should lock the Android back button once the save landed, until Goal saved is in front", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderChangedGoal();
      await user.press(saveGoalButton());
      expect(await pressAndroidBackButton()).toBe(true);

      routerMock.isFocused = false;
      await rerender(summaryTree({ days_per_week: 4 }, boardAnswers));

      expect(await pressAndroidBackButton()).toBe(false);
    });
  });

  describe("fix round", () => {
    it("should read as the stored goal again, not busy, when Your priorities regains focus after Save goal opened Goal saved", async () => {
      // The flow opened on Your priorities, so no equipment question is in the stack.
      routerMock.stackRouteNames = ["summary"];
      const user = userEvent.setup();
      const { rerender } = await renderChangedGoal();
      await user.press(saveGoalButton());
      expect(routerMock.push).toHaveBeenCalledWith(goalSavedPath());
      routerMock.isFocused = false;
      await rerender(summaryTree({ days_per_week: 4 }, boardAnswers));

      routerMock.isFocused = true;
      await rerender(summaryTree({ days_per_week: 4 }, boardAnswers));

      expect(screen.getByRole("button", { name: GOAL_SUMMARY.backLabel })).toBeEnabled();
      expect(screen.queryByRole("button", { busy: true })).not.toBeOnTheScreen();
      expect(doneButton()).toBeEnabled();
      expect(buildFromGoalButton()).toBeEnabled();
      expect(await pressAndroidBackButton()).toBe(false);
      await user.press(buildFromGoalButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should do nothing when Try again on the toast is pressed after the screen has gone", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      const { rerender } = await renderStoredGoal();
      await user.press(buildFromGoalButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });

      await rerender(
        <ThemeProvider fixedPreference="dark">
          <ToastProvider>{null}</ToastProvider>
        </ThemeProvider>,
      );
      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it.each([
      ["a first goal", () => render(summaryTree(boardAnswers)), "Save goal and build my routine"],
      ["the stored goal", () => render(summaryTree({}, boardAnswers)), "Build my routine"],
    ] as const)(
      "should keep the busy button and the rows of %s when the routines are read again as the new routine, mid build",
      async (_name, renderScreen, buttonName) => {
        mockRoutine = null;
        const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
        buildRoutineFake.build.mockReturnValue(building.promise);
        const user = userEvent.setup();
        const { rerender } = await renderScreen();
        const answers = buttonName === "Build my routine" ? {} : boardAnswers;
        const openedWith = buttonName === "Build my routine" ? boardAnswers : undefined;
        const rowBefore = hasNoDirectWorkRow();
        await user.press(screen.getByRole("button", { name: buttonName }));
        const busyBefore = screen.getByRole("button", { busy: true });

        mockRoutine = wholeBodyRoutine;
        await rerender(summaryTree(answers, openedWith));

        expect(
          screen.getByRole("button", { name: GOAL_SUMMARY_BUILD.savingName, busy: true }),
        ).toBeOnTheScreen();
        expect(busyBefore).toBeOnTheScreen();
        expect(screen.queryByRole("button", { name: "Done" })).not.toBeOnTheScreen();
        expect(
          screen.queryByRole("button", { name: TRAIN_GOAL_NO_ROUTINE.buildingName }),
        ).not.toBeOnTheScreen();
        expect(hasNoDirectWorkRow()).toBe(rowBefore);
        await act(() => {
          building.settle({ kind: "failed" });
        });
      },
    );

    it("should draw different rows for the new routine once the screen is idle again, so the freeze is what holds them", async () => {
      mockRoutine = null;
      const { rerender } = await renderStoredGoal();
      const rowBefore = hasNoDirectWorkRow();

      mockRoutine = wholeBodyRoutine;
      await rerender(summaryTree({}, boardAnswers));

      expect(hasNoDirectWorkRow()).not.toBe(rowBefore);
    });

    it("should finish once when Done is pressed twice and the flow can no longer go back after the first", async () => {
      routerMock.stackRouteNames = ["summary"];
      routerMock.parentGoBack.mockImplementation(() => {
        routerMock.parentCanGoBack.mockReturnValue(false);
      });
      await renderStoredGoal();

      await pressTwiceInTheSameMoment(doneButton());

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.replace).not.toHaveBeenCalled();
    });
  });
});
