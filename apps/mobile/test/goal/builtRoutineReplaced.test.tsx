import {
  ASSISTANT_CARD_WORDS,
  BUILT_ROUTINE_SCREEN,
  GOAL_ROUTINE_ACTIONS,
  RETRY_LABEL,
} from "@keylow/core/copy";
import { cleanup, render, screen, userEvent } from "@testing-library/react-native";
import { useEffect } from "react";
import { AccessibilityInfo } from "react-native";

import {
  BuiltRoutineScreen,
  GoalRoutineBuildProvider,
  useGoalRoutineBuild,
} from "../../components/GoalQuestionnaire";
import { ToastProvider } from "../../components/ui";
import { trainPath } from "../../lib/routineRoutes";
import { ThemeProvider } from "../../lib/theme";
import { pressAndroidBackButton, spyOnAndroidBackButton } from "../support/androidBackButton";
import {
  buildRoutineFake,
  builtRoutineFixture,
  resetBuildRoutineFake,
} from "../support/buildRoutineFromGoalFake";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { pressTwiceInTheSameMoment } from "../support/sameTickPress";

import type { RoutineDetail } from "@keylow/api-client";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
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

// The routines the cache holds by id. The built routine is not in it, so the screen draws the one the build made.
let mockStoredRoutines: Record<string, RoutineDetail> = {};
jest.mock("@keylow/api-client", () => ({
  useRoutine: (id: string | undefined) => ({
    data: id === undefined ? undefined : mockStoredRoutines[id],
  }),
  useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
    "../support/buildRoutineFromGoalFake",
  ).useBuildRoutineFromGoalMock,
}));

const builtRoutine = builtRoutineFixture();
const earlierRoutine = { ...builtRoutineFixture("Home dumbbells"), id: "routine-earlier" };

// Builds once when it opens, as Build a routine from this goal does before the route shows the screen, so the
// flow's provider holds the routine and the one it replaced.
function ShowsTheBuiltRoutine() {
  const { build, builtRoutine: built } = useGoalRoutineBuild();
  useEffect(() => {
    void build();
  }, [build]);

  return built === null ? null : <BuiltRoutineScreen routine={built} />;
}

const screenTree = () => (
  <ThemeProvider fixedPreference="dark">
    <ToastProvider>
      <GoalRoutineBuildProvider>
        <ShowsTheBuiltRoutine />
      </GoalRoutineBuildProvider>
    </ToastProvider>
  </ThemeProvider>
);

async function renderReplacedRoutine() {
  buildRoutineFake.build.mockResolvedValue({
    kind: "built",
    routine: builtRoutine,
    replacedRoutineId: earlierRoutine.id,
  });
  await render(screenTree());
  return userEvent.setup();
}

const undoButton = () => screen.getByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel });
const doneButton = () => screen.getByRole("button", { name: "Done" });

describe("the built routine screen, built over an active routine", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/GoalQuestionnaire"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetBuildRoutineFake();
    spyOnAndroidBackButton();
    mockStoredRoutines = { [earlierRoutine.id]: earlierRoutine };
    jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  describe("goals.routine-built · replaced-active", () => {
    it("should say which routine it took over from, and that it is kept under Routines", async () => {
      await renderReplacedRoutine();

      expect(
        screen.getByLabelText("Upper lower and full body is your active routine"),
      ).toBeOnTheScreen();
      expect(
        screen.getByText("Was Home dumbbells, which is kept under Routines"),
      ).toBeOnTheScreen();
      expect(screen.queryByText("Your week plans from it today")).not.toBeOnTheScreen();
    });

    it("should keep Undo, Edit routine and Done as the first build draws them", async () => {
      await renderReplacedRoutine();

      expect(undoButton()).toBeEnabled();
      expect(screen.getByRole("button", { name: "Edit routine" })).toBeOnTheScreen();
      expect(doneButton()).toBeEnabled();
    });

    it("should draw the plain line while the earlier routine's name is not read", async () => {
      mockStoredRoutines = {};
      await renderReplacedRoutine();

      expect(screen.getByText("Your week plans from it today")).toBeOnTheScreen();
      expect(screen.queryByText(/Was /)).not.toBeOnTheScreen();
    });

    it("should draw the plain line after a build that replaced nothing", async () => {
      buildRoutineFake.build.mockResolvedValue({
        kind: "built",
        routine: builtRoutine,
        replacedRoutineId: null,
      });
      await render(screenTree());

      expect(screen.getByText("Your week plans from it today")).toBeOnTheScreen();
    });
  });

  describe("Undo from replaced-active", () => {
    it("should draw the muted Undone card with the earlier routine active again, no line under it and Done alone", async () => {
      const user = await renderReplacedRoutine();

      await user.press(undoButton());

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText("Undone")).toBeOnTheScreen();
      expect(screen.getByText("Home dumbbells is your active routine again")).toBeOnTheScreen();
      expect(screen.queryByText(BUILT_ROUTINE_SCREEN.undoneBody)).not.toBeOnTheScreen();
      expect(screen.queryByText(/is removed/)).not.toBeOnTheScreen();
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(1);
      expect(buttons[0]).toBe(doneButton());
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
    });

    it("should announce the Undone card and the earlier routine, and not the line a plain Undo says", async () => {
      const user = await renderReplacedRoutine();

      await user.press(undoButton());

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenLastCalledWith(
        "Undone. Home dumbbells is your active routine again",
      );
    });

    it("should leave for Train on Done, and on the Android back button", async () => {
      const user = await renderReplacedRoutine();
      await user.press(undoButton());

      await user.press(doneButton());
      expect(routerMock.dismissTo).toHaveBeenCalledWith(trainPath());

      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.dismissTo).toHaveBeenCalledTimes(2);
    });

    it("should draw the Undone card with no line when the earlier routine's name was never read", async () => {
      mockStoredRoutines = {};
      const user = await renderReplacedRoutine();

      await user.press(undoButton());

      expect(screen.getByLabelText("Undone")).toBeOnTheScreen();
      expect(screen.queryByText(/is your active routine again/)).not.toBeOnTheScreen();
      expect(screen.queryByText("No routine is active")).not.toBeOnTheScreen();
      expect(doneButton()).toBeEnabled();
    });

    it("should undo once when Undo is pressed twice in the same moment", async () => {
      await renderReplacedRoutine();

      await pressTwiceInTheSameMoment(undoButton());

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
    });

    it("should say Undo is gone, and not that the earlier routine is active, when the earlier routine was deleted meanwhile", async () => {
      buildRoutineFake.undo.mockResolvedValue({
        kind: "unavailable",
        reason: "previous_unavailable",
      });
      const user = await renderReplacedRoutine();

      await user.press(undoButton());

      expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoUnavailable)).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
      ).not.toBeOnTheScreen();
      expect(screen.queryByText(/is your active routine again/)).not.toBeOnTheScreen();
    });

    it("should show the danger toast when Undo fails, and do nothing when Try again is pressed after the card's own Undo worked", async () => {
      buildRoutineFake.undo.mockResolvedValueOnce({ kind: "failed" });
      const user = await renderReplacedRoutine();
      await user.press(undoButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoFailed)).toBeOnTheScreen();
      await user.press(undoButton());
      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Home dumbbells is your active routine again")).toBeOnTheScreen();

      await user.press(tryAgain);

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(2);
    });
  });

  it("should do nothing when Try again on the Undo failed toast is pressed after the screen has gone", async () => {
    buildRoutineFake.undo.mockResolvedValueOnce({ kind: "failed" });
    const user = await renderReplacedRoutine();
    await user.press(undoButton());
    const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });

    await screen.rerender(
      <ThemeProvider fixedPreference="dark">
        <ToastProvider>{null}</ToastProvider>
      </ThemeProvider>,
    );
    await user.press(tryAgain);

    expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
  });
});
