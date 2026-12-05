import { ASSISTANT_CARD_WORDS, GOAL_ROUTINE_ACTIONS } from "@keylow/core/copy";
import { act, cleanup, render, screen, userEvent } from "@testing-library/react-native";
import { useSyncExternalStore } from "react";

import GoalLayout from "../../app/goal/_layout";
import GoalRoutineRoute from "../../app/goal/routine";
import GoalSummaryRoute from "../../app/goal/summary";
import { ToastProvider } from "../../components/ui";
import { goalRoutinePath } from "../../lib/goalRoutes";
import { editRoutinePath, trainPath } from "../../lib/routineRoutes";
import { ThemeProvider } from "../../lib/theme";
import {
  buildRoutineFake,
  builtRoutineFixture,
  resetBuildRoutineFake,
} from "../support/buildRoutineFromGoalFake";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import {
  resetTrainingGoalsRead,
  storedGoalRow,
  trainingGoalsRead,
} from "../support/trainingGoalsRead";

import type { GoalAnswers } from "@keylow/core/training";
import type { ReactNode } from "react";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
// No one is signed in, so the layout finds no kept answers.
jest.mock("../../lib/supabase", () => ({ readStoredUserId: () => Promise.resolve(null) }));
jest.mock("../../lib/useReadsEnabled", () => ({
  useReadsEnabled: jest.requireActual<{ useReadsEnabledMock: unknown }>(
    "../support/trainingGoalsRead",
  ).useReadsEnabledMock,
}));

const mockSave = jest.fn<Promise<unknown>, [GoalAnswers]>();
jest.mock("@keylow/api-client", () => ({
  useTrainingGoals: jest.requireActual<{ useTrainingGoalsMock: unknown }>(
    "../support/trainingGoalsRead",
  ).useTrainingGoalsMock,
  // No routine is active, which is what a first goal is.
  useActiveRoutine: () => ({ data: null, isPending: false, isError: false }),
  useRoutine: () => ({ data: undefined }),
  useSaveTrainingGoals: () => ({
    isPending: false,
    mutateAsync: (answers: GoalAnswers) => mockSave(answers),
  }),
  useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
    "../support/buildRoutineFromGoalFake",
  ).useBuildRoutineFromGoalMock,
}));

// The flow's stack, as a stand-in that draws the screen in front: Your priorities until a push opens the built
// routine, which is how the real stack's top screen changes. What the layout holds above it stays mounted.
let mockScreenInFront: "summary" | "routine" | "nothing" = "nothing";
const screenListeners = new Set<() => void>();
const setScreenInFront = (screenInFront: typeof mockScreenInFront) => {
  mockScreenInFront = screenInFront;
  screenListeners.forEach((listener) => {
    listener();
  });
};

// Brings the screen in front that a push asked for, as the real stack does when a screen is pushed.
async function followPushes() {
  await act(() => {
    if (routerMock.push.mock.calls.some(([path]) => path === goalRoutinePath())) {
      setScreenInFront("routine");
    }
  });
}
jest.mock("expo-router", () => {
  const { mockExpoRouter } = jest.requireActual<{
    mockExpoRouter: { Stack: { Screen: unknown } };
  }>("../support/expoRouterMock");

  return {
    ...mockExpoRouter,
    Stack: Object.assign(() => <MockStackInFront />, mockExpoRouter.Stack),
  };
});

function MockStackInFront() {
  const inFront = useSyncExternalStore(
    (listener) => {
      screenListeners.add(listener);
      return () => {
        screenListeners.delete(listener);
      };
    },
    () => mockScreenInFront,
  );
  const screens: Record<typeof mockScreenInFront, ReactNode> = {
    summary: <GoalSummaryRoute />,
    routine: <GoalRoutineRoute />,
    nothing: null,
  };

  return screens[inFront];
}

const renderFlow = async () =>
  render(
    <ThemeProvider fixedPreference="dark">
      <ToastProvider>
        <GoalLayout />
      </ToastProvider>
    </ThemeProvider>,
  );

describe("the goal flow's build", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/GoalQuestionnaire"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetTrainingGoalsRead();
    resetBuildRoutineFake();
    mockSave.mockReset();
    mockSave.mockResolvedValue({});
    mockScreenInFront = "nothing";
  });

  afterEach(async () => {
    await cleanup();
  });

  it("should draw the built routine from the build that Your priorities made, and undo that same build", async () => {
    // The stored goal opened again, with no routine, which offers Build my routine.
    trainingGoalsRead.row = storedGoalRow;
    const user = userEvent.setup();
    await renderFlow();
    await act(() => {
      setScreenInFront("summary");
    });
    await user.press(
      await screen.findByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
    );
    await followPushes();

    expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    expect(screen.getByRole("heading", { name: "Your routine" })).toBeOnTheScreen();
    expect(screen.getByRole("heading", { name: "Monday · Upper" })).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }));
    expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
    expect(buildRoutineFake.mountedInstances).toBe(1);
  });

  it("should draw the routine the build returned, by its stored name", async () => {
    buildRoutineFake.build.mockResolvedValue({
      kind: "built",
      routine: builtRoutineFixture("Full body"),
      replacedRoutineId: null,
    });
    trainingGoalsRead.row = storedGoalRow;
    const user = userEvent.setup();
    await renderFlow();
    await act(() => {
      setScreenInFront("summary");
    });

    await user.press(
      await screen.findByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
    );
    await followPushes();

    expect(screen.getByText("Full body is your active routine")).toBeOnTheScreen();
  });

  it("should open the routine editor on the built routine from the flow, when Edit routine is pressed", async () => {
    trainingGoalsRead.row = storedGoalRow;
    const user = userEvent.setup();
    await renderFlow();
    await act(() => {
      setScreenInFront("summary");
    });
    await user.press(
      await screen.findByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
    );
    await followPushes();

    await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine }));

    expect(routerMock.push).toHaveBeenLastCalledWith(editRoutinePath(builtRoutineFixture().id));
  });

  it("should go to Train when the built routine's address is opened with nothing built", async () => {
    await renderFlow();

    await act(() => {
      setScreenInFront("routine");
    });

    expect(routerMock.redirect).toHaveBeenCalledWith(trainPath());
  });
});
