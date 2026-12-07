import {
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SUMMARY_BUILD,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_OFFLINE_TITLE,
} from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, cleanup, render, screen, userEvent, within } from "@testing-library/react-native";

import GoalSavedRoute from "../../app/goal/saved";
import { GoalRoutineBuildProvider } from "../../components/GoalQuestionnaire";
import { ToastProvider } from "../../components/ui";
import { goalPath, goalRoutinePath } from "../../lib/goalRoutes";
import { trainPath } from "../../lib/routineRoutes";
import { ThemeProvider } from "../../lib/theme";
import { pressAndroidBackButton, spyOnAndroidBackButton } from "../support/androidBackButton";
import { buildRoutineFake, resetBuildRoutineFake } from "../support/buildRoutineFromGoalFake";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { pressTwiceInTheSameMoment } from "../support/sameTickPress";

import type { ActiveRoutine } from "@keylow/api-client";
import type { ReactNode } from "react";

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

let mockRoutine: ActiveRoutine | null = null;
let mockRoutineStatus: "ready" | "pending" | "error" = "ready";
jest.mock("@keylow/api-client", () => ({
  useActiveRoutine: () =>
    mockRoutineStatus === "ready"
      ? { data: mockRoutine, isPending: false, isError: false }
      : {
          data: undefined,
          isPending: mockRoutineStatus === "pending",
          isError: mockRoutineStatus === "error",
        },
  useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
    "../support/buildRoutineFromGoalFake",
  ).useBuildRoutineFromGoalMock,
}));

// The board's invented routine, which the person made by hand.
const activeRoutine: ActiveRoutine = {
  id: "routine-active",
  name: "Home dumbbells",
  activatedAt: null,
  days: [{ id: "day", name: "Day", position: 0, weekday: null, exercises: [] }],
};

const savedTree = (children: ReactNode = <GoalSavedRoute />) => (
  <ThemeProvider fixedPreference="dark">
    <ToastProvider>
      <GoalRoutineBuildProvider>{children}</GoalRoutineBuildProvider>
    </ToastProvider>
  </ThemeProvider>
);

const renderGoalSaved = async () => render(savedTree());

const doneButton = () => screen.getByRole("button", { name: "Done" });
const buildButton = () => screen.getByRole("button", { name: "Build a routine from this goal" });

// The Goal screen, the six questions, Your priorities and Goal saved, in the flow's stack.
const questionRouteNames = Array.from({ length: 6 }, () => "[step]");

function deferred<Value>() {
  let settle: (value: Value) => void = () => undefined;
  const promise = new Promise<Value>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

describe("goals.saved · build-offer", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/GoalQuestionnaire"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetBuildRoutineFake();
    spyOnAndroidBackButton();
    mockRoutine = activeRoutine;
    mockRoutineStatus = "ready";
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  describe("what it draws", () => {
    it("should draw the Goal saved header with no back button", async () => {
      await renderGoalSaved();

      expect(screen.getByRole("heading", { name: "Goal saved" })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: /back/i })).not.toBeOnTheScreen();
    });

    it("should draw the success banner as a status that names the routine that stays active", async () => {
      await renderGoalSaved();

      const status = screen.getByRole("status");
      expect(within(status).getByText("Your goal is saved")).toBeOnTheScreen();
      expect(
        within(status).getByText(
          "Home dumbbells is still your active routine. Nothing in it changed.",
        ),
      ).toBeOnTheScreen();
    });

    it("should draw the offer card, named by its title, with the routine that is kept under Routines", async () => {
      await renderGoalSaved();

      const card = screen.getByLabelText("A routine for this goal");
      expect(card).toHaveProp("role", "region");
      expect(within(card).getByText("A routine for this goal")).toBeOnTheScreen();
      expect(
        within(card).getByText(
          "Ki-Lo can build a week from your new answers and make it your routine. Home dumbbells is kept under Routines.",
        ),
      ).toBeOnTheScreen();
    });

    it("should stack Done, then Build a routine from this goal, and nothing else", async () => {
      await renderGoalSaved();

      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toBe(doneButton());
      expect(buttons[1]).toBe(buildButton());
      expect(doneButton()).toBeEnabled();
      expect(buildButton()).toBeEnabled();
    });

    it("should draw the banner and the card with their titles alone while the routine is being read", async () => {
      mockRoutineStatus = "pending";
      await renderGoalSaved();

      expect(screen.getByText("Your goal is saved")).toBeOnTheScreen();
      expect(screen.getByText("A routine for this goal")).toBeOnTheScreen();
      expect(screen.queryByText(/is still your active routine/)).not.toBeOnTheScreen();
      expect(screen.queryByText(/is kept under Routines/)).not.toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
    });

    it.each([
      ["could not be read", "error", null],
      ["says there is none", "ready", null],
    ] as const)(
      "should draw the titles alone and still build, plainly, when the read %s",
      async (_name, status, routine) => {
        mockRoutineStatus = status;
        mockRoutine = routine;
        const user = userEvent.setup();
        await renderGoalSaved();

        expect(screen.getByText("Your goal is saved")).toBeOnTheScreen();
        expect(screen.queryByText(/is still your active routine/)).not.toBeOnTheScreen();
        expect(screen.queryByText(/is kept under Routines/)).not.toBeOnTheScreen();

        await user.press(buildButton());

        expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
        expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
      },
    );
  });

  describe("Done and the Android back button", () => {
    it("should end the flow back on the Goal screen when the flow was opened from it", async () => {
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary", "saved"];
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(doneButton());

      expect(routerMock.dismissTo).toHaveBeenCalledTimes(1);
      expect(routerMock.dismissTo).toHaveBeenCalledWith(goalPath());
      expect(routerMock.back).not.toHaveBeenCalled();
    });

    it("should close the whole flow where it was opened when there is no Goal screen under it", async () => {
      routerMock.stackRouteNames = ["summary", "saved"];
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(doneButton());

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.back).not.toHaveBeenCalled();
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
    });

    it("should make the Android back button do what Done does", async () => {
      routerMock.stackRouteNames = ["summary", "saved"];
      await renderGoalSaved();

      expect(await pressAndroidBackButton()).toBe(true);

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.back).not.toHaveBeenCalled();
    });

    it("should leave the Android back button to the screen in front once Goal saved is not focused", async () => {
      const { rerender } = await renderGoalSaved();
      expect(await pressAndroidBackButton()).toBe(true);

      routerMock.isFocused = false;
      await rerender(savedTree());

      expect(await pressAndroidBackButton()).toBe(false);
    });
  });

  describe("Build a routine from this goal", () => {
    it("should build once at once and open the built routine", async () => {
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should show the button busy under the building words, disable Done and take no second press", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      expect(
        await screen.findByRole("button", { name: TRAIN_GOAL_NO_ROUTINE.buildingName, busy: true }),
      ).toBeBusy();
      expect(doneButton()).toBeDisabled();
      await user.press(doneButton());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
    });

    it("should consume the Android back button while it builds and give it back when the build settles", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
      expect(doneButton()).toBeEnabled();
      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
    });

    it("should stay busy with Done disabled after the build lands, while the built routine opens", async () => {
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      expect(
        screen.getByRole("button", { name: TRAIN_GOAL_NO_ROUTINE.buildingName, busy: true }),
      ).toBeOnTheScreen();
      expect(doneButton()).toBeDisabled();
      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
    });

    it("should build once when the button is pressed twice in the same moment", async () => {
      await renderGoalSaved();

      await pressTwiceInTheSameMoment(buildButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should keep the name the banner showed while the routine list refreshes under the build", async () => {
      const user = userEvent.setup();
      const { rerender } = await renderGoalSaved();
      await user.press(buildButton());

      mockRoutine = { ...activeRoutine, name: "Upper lower and full body" };
      await rerender(savedTree());

      expect(screen.getByText(/Home dumbbells is still your active routine/)).toBeOnTheScreen();
      expect(screen.queryByText(/Upper lower and full body/)).not.toBeOnTheScreen();
    });

    it("should draw the busy button as a new view, and the ready one after a failure as not busy", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = userEvent.setup();
      await renderGoalSaved();
      const ready = buildButton();

      await user.press(ready);
      const busy = screen.getByRole("button", {
        name: TRAIN_GOAL_NO_ROUTINE.buildingName,
        busy: true,
      });
      await act(() => {
        building.settle({ kind: "failed" });
      });

      const again = buildButton();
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
        await renderGoalSaved();

        await user.press(buildButton());

        expect(await screen.findByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).toBeOnTheScreen();
        expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
        expect(screen.queryByRole("alert")).not.toBeOnTheScreen();
        expect(buildButton()).toBeEnabled();
        expect(buildButton()).not.toBeBusy();
        expect(doneButton()).toBeEnabled();
        expect(routerMock.push).not.toHaveBeenCalled();
      },
    );

    it("should treat a build that throws as a failed build, so the screen is never left busy", async () => {
      buildRoutineFake.build.mockRejectedValue(new Error("unexpected"));
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      expect(await screen.findByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
      expect(doneButton()).toBeEnabled();
    });

    it("should build again when Try again on the toast is pressed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());

      await user.press(await screen.findByRole("button", { name: RETRY_LABEL }));

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledWith(goalRoutinePath());
    });

    it("should build once when Try again is pressed twice in the same moment", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });

      await pressTwiceInTheSameMoment(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
    });

    it("should build nothing when Try again on an older toast is pressed after the footer's build has landed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      await user.press(buildButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledTimes(1);

      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).toHaveBeenCalledTimes(1);
    });

    it("should build nothing when Try again on an older toast is pressed after the week was refused", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      buildRoutineFake.build.mockResolvedValueOnce({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      await user.press(buildButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);

      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(routerMock.push).not.toHaveBeenCalled();
    });
  });

  describe("a week that cannot be made", () => {
    const refusal = { kind: "cannot_build", refusal: { reason: "no_exercises" } } as const;

    it("should draw the review banner as an alert, with Change my answers and Done, no Try again and no reason", async () => {
      buildRoutineFake.build.mockResolvedValue(refusal);
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(buildButton());

      const alert = screen.getByRole("alert");
      expect(within(alert).getByText(GOAL_SUMMARY_BUILD.cannotBuildTitle)).toBeOnTheScreen();
      expect(within(alert).getByText(GOAL_ROUTINE_CANNOT_BUILD_BODY)).toBeOnTheScreen();
      const buttons = screen.getAllByRole("button");
      expect(buttons).toHaveLength(2);
      expect(buttons[0]).toBe(
        screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }),
      );
      expect(buttons[1]).toBe(doneButton());
      expect(doneButton()).toBeEnabled();
      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
      expect(screen.queryByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).not.toBeOnTheScreen();
      expect(screen.queryByLabelText("A routine for this goal")).not.toBeOnTheScreen();
      expect(screen.getByText("Your goal is saved")).toBeOnTheScreen();
    });

    it("should go back to What can you use?, popping Goal saved and Your priorities, when Change my answers is pressed", async () => {
      routerMock.stackRouteNames = ["index", ...questionRouteNames, "summary", "saved"];
      routerMock.stackRouteParams = [
        undefined,
        ...questionRouteNames.map((_name, position) => ({ step: String(position + 1) })),
        undefined,
        undefined,
      ];
      buildRoutineFake.build.mockResolvedValue(refusal);
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.changeMyAnswers }));

      // The question 6, Your priorities and Goal saved are popped, so the question 5 is in front.
      expect(routerMock.dismiss).toHaveBeenCalledTimes(1);
      expect(routerMock.dismiss).toHaveBeenCalledWith(3);
    });

    it("should end the flow on Done", async () => {
      routerMock.stackRouteNames = ["summary", "saved"];
      buildRoutineFake.build.mockResolvedValue(refusal);
      const user = userEvent.setup();
      await renderGoalSaved();
      await user.press(buildButton());

      await user.press(doneButton());

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
    });
  });

  describe("offline", () => {
    it("should draw the offline banner as a status over the content, dim the build and keep Done working", async () => {
      onlineManager.setOnline(false);
      routerMock.stackRouteNames = ["summary", "saved"];
      const user = userEvent.setup();
      await renderGoalSaved();

      // The offline banner is a status, above the success banner, which is one too.
      expect(screen.getAllByRole("status")).toHaveLength(2);
      expect(screen.getByText(TRAIN_OFFLINE_TITLE)).toBeOnTheScreen();
      expect(screen.getByText(TRAIN_GOAL_NO_ROUTINE.offlineLine)).toBeOnTheScreen();
      expect(buildButton()).toBeDisabled();
      await user.press(buildButton());
      expect(buildRoutineFake.build).not.toHaveBeenCalled();
      expect(doneButton()).toBeEnabled();
      await user.press(doneButton());
      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
    });

    it("should lose the banner and work again when the connection returns, with no reload", async () => {
      onlineManager.setOnline(false);
      await renderGoalSaved();
      expect(buildButton()).toBeDisabled();

      await act(() => {
        onlineManager.setOnline(true);
      });

      expect(screen.queryByText(TRAIN_OFFLINE_TITLE)).not.toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
    });
  });

  describe("fix round", () => {
    it("should do nothing when Try again on the toast is pressed after the screen has gone", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      const { rerender } = await renderGoalSaved();
      await user.press(buildButton());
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

    it("should finish once when Done is pressed twice and the flow can no longer go back after the first", async () => {
      routerMock.stackRouteNames = ["summary", "saved"];
      routerMock.parentGoBack.mockImplementation(() => {
        routerMock.parentCanGoBack.mockReturnValue(false);
      });
      await renderGoalSaved();

      await pressTwiceInTheSameMoment(doneButton());

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should finish once when the Android back button is pressed twice in a row", async () => {
      routerMock.stackRouteNames = ["summary", "saved"];
      routerMock.parentGoBack.mockImplementation(() => {
        routerMock.parentCanGoBack.mockReturnValue(false);
      });
      await renderGoalSaved();

      await pressAndroidBackButton();
      await pressAndroidBackButton();

      expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should replace the flow with Train on Done when the flow is the only screen there is", async () => {
      routerMock.stackRouteNames = ["saved"];
      routerMock.parentCanGoBack.mockReturnValue(false);
      const user = userEvent.setup();
      await renderGoalSaved();

      await user.press(doneButton());

      expect(routerMock.replace).toHaveBeenCalledTimes(1);
      expect(routerMock.replace).toHaveBeenCalledWith(trainPath());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
    });

    it("should draw no offer card once the week was refused, and keep both banners", async () => {
      buildRoutineFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_exercises" },
      });
      const user = userEvent.setup();
      await renderGoalSaved();
      expect(screen.getByLabelText("A routine for this goal")).toBeOnTheScreen();

      await user.press(buildButton());

      expect(screen.queryByLabelText("A routine for this goal")).not.toBeOnTheScreen();
      expect(
        screen.queryByText(/Ki-Lo can build a week from your new answers/),
      ).not.toBeOnTheScreen();
      expect(screen.getByText("Your goal is saved")).toBeOnTheScreen();
      expect(screen.getByText(GOAL_SUMMARY_BUILD.cannotBuildTitle)).toBeOnTheScreen();
    });
  });
});
