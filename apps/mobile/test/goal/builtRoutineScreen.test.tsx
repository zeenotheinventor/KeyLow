import {
  ASSISTANT_CARD_WORDS,
  BUILT_ROUTINE_SCREEN,
  describeBuiltFromGoal,
  describeBuiltRoutineRemoved,
  describeRoutineActiveSub,
  describeRoutineActiveTitle,
  GOAL_ROUTINE_ACTIONS,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
} from "@keylow/core/copy";
import { act, cleanup, render, screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import { BuiltRoutineScreen, GoalRoutineBuildProvider } from "../../components/GoalQuestionnaire";
import { ToastProvider } from "../../components/ui";
import { editRoutinePath, trainPath } from "../../lib/routineRoutes";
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

// What `useRoutine` reads for the built routine's id: the routine as it is stored now, which a test sets after an
// edit, or undefined while the cache holds nothing more than the build gave.
let mockStoredRoutine: RoutineDetail | undefined;
jest.mock("@keylow/api-client", () => ({
  useRoutine: () => ({ data: mockStoredRoutine }),
  useBuildRoutineFromGoal: jest.requireActual<{ useBuildRoutineFromGoalMock: unknown }>(
    "../support/buildRoutineFromGoalFake",
  ).useBuildRoutineFromGoalMock,
}));

const routine = builtRoutineFixture();

// The flow's build is the one the screen undoes, so the screen is drawn inside the flow's provider.
const screenTree = (shown: RoutineDetail = routine) => (
  <ThemeProvider fixedPreference="dark">
    <ToastProvider>
      <GoalRoutineBuildProvider>
        <BuiltRoutineScreen routine={shown} />
      </GoalRoutineBuildProvider>
    </ToastProvider>
  </ThemeProvider>
);

async function renderBuiltRoutine(shown: RoutineDetail = routine) {
  await render(screenTree(shown));
}

const undoButton = () => screen.getByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel });
const doneButton = () => screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.done });
const buildButton = () => screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine });
const activeTitle = describeRoutineActiveTitle(routine.name);

function deferred<Value>() {
  let settle: (value: Value) => void = () => undefined;
  const promise = new Promise<Value>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

// The listitem at a position, failing loudly when the screen drew fewer lines than the test expects.
const lineAt = (lines: ReturnType<typeof screen.getAllByRole>, index: number) => {
  const line = lines[index];
  if (line === undefined) {
    throw new Error(`No line at position ${index}`);
  }
  return line;
};

describe("the built routine screen", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/GoalQuestionnaire"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetBuildRoutineFake();
    spyOnAndroidBackButton();
    mockStoredRoutine = undefined;
    jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
  });

  afterEach(async () => {
    await cleanup();
    jest.restoreAllMocks();
  });

  describe("goals.routine-built", () => {
    it("should draw the Your routine header with no back button", async () => {
      await renderBuiltRoutine();

      expect(screen.getByRole("heading", { name: BUILT_ROUTINE_SCREEN.title })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: /back/i })).not.toBeOnTheScreen();
    });

    it("should draw the card named by its title, with the line that says the week plans from it", async () => {
      await renderBuiltRoutine();

      expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();
      expect(screen.getByText(activeTitle)).toBeOnTheScreen();
      expect(screen.getByText(describeRoutineActiveSub(null))).toBeOnTheScreen();
      expect(undoButton()).toBeEnabled();
    });

    it("should draw every day open, with its heading and its summary from the routine", async () => {
      await renderBuiltRoutine();

      expect(screen.getByRole("heading", { name: "Monday · Upper" })).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: "Wednesday · Lower" })).toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: "Friday · Full body" })).toBeOnTheScreen();
      expect(screen.getAllByText("4 exercises · 12 sets · about 40 min")).toHaveLength(3);
    });

    it("should draw each exercise on one line with its target, from the stored routine", async () => {
      await renderBuiltRoutine();

      const lines = screen.getAllByRole("listitem");
      expect(lines).toHaveLength(12);
      expect(within(lineAt(lines, 0)).getByText("Dumbbell Bench Press")).toBeOnTheScreen();
      expect(within(lineAt(lines, 0)).getByText("3 × 8 to 10 · RIR 2")).toBeOnTheScreen();
      expect(within(lineAt(lines, 7)).getByText("Seated Leg Curl")).toBeOnTheScreen();
      expect(within(lineAt(lines, 7)).getByText("3 × 12 to 15 · RIR 1")).toBeOnTheScreen();
      expect(within(lineAt(lines, 11)).getByText("Side Lateral Raise")).toBeOnTheScreen();
      expect(within(lineAt(lines, 11)).getByText("3 × 12 to 15 · RIR 1")).toBeOnTheScreen();
    });

    it("should take each number from the routine and add nothing up itself", async () => {
      const fourSets: RoutineDetail = {
        ...routine,
        days: routine.days.slice(0, 1).map((day) => ({
          ...day,
          exercises: day.exercises.map((exercise) => ({ ...exercise, target_sets: 4 })),
        })),
      };

      await renderBuiltRoutine(fourSets);

      expect(screen.getByText("4 exercises · 16 sets · about 50 min")).toBeOnTheScreen();
      expect(screen.getAllByText("4 × 8 to 10 · RIR 2")).toHaveLength(4);
    });

    it("should name a day with no weekday by its name alone", async () => {
      const anyDay: RoutineDetail = {
        ...routine,
        days: routine.days.slice(0, 1).map((day) => ({ ...day, weekday: null })),
      };

      await renderBuiltRoutine(anyDay);

      expect(screen.getByRole("heading", { name: "Upper" })).toBeOnTheScreen();
    });

    it("should draw the Edit routine link as the card's last row and Done as the footer", async () => {
      await renderBuiltRoutine();

      expect(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine })).toBeEnabled();
      expect(doneButton()).toBeEnabled();
      const words =
        screen.root
          ?.queryAll((node) => node.type === "Text")
          .map((node) => String(node.props.children)) ?? [];
      expect(words.indexOf("Side Lateral Raise")).toBeLessThan(
        words.indexOf(GOAL_ROUTINE_ACTIONS.editRoutine),
      );
      expect(words.indexOf(GOAL_ROUTINE_ACTIONS.editRoutine)).toBeLessThan(
        words.lastIndexOf(GOAL_ROUTINE_ACTIONS.done),
      );
    });

    it("should announce the card's title when the screen opens", async () => {
      await renderBuiltRoutine();

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(activeTitle);
    });

    it("should dismiss the flow to the Train tab when Done is pressed, whatever opened the flow", async () => {
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(doneButton());

      expect(routerMock.dismissTo).toHaveBeenCalledTimes(1);
      expect(routerMock.dismissTo).toHaveBeenCalledWith(trainPath());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
      expect(routerMock.replace).not.toHaveBeenCalled();
    });

    it("should do what Done does when the Android back button is pressed", async () => {
      await renderBuiltRoutine();

      expect(await pressAndroidBackButton()).toBe(true);

      expect(routerMock.dismissTo).toHaveBeenCalledTimes(1);
      expect(routerMock.dismissTo).toHaveBeenCalledWith(trainPath());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
    });

    it("should replace the flow with the Train tab when nothing is under it, as after a cold link", async () => {
      routerMock.parentCanGoBack.mockReturnValue(false);
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(doneButton());
      expect(await pressAndroidBackButton()).toBe(true);

      expect(routerMock.replace).toHaveBeenCalledTimes(2);
      expect(routerMock.replace).toHaveBeenCalledWith(trainPath());
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
    });

    it("should push the routine editor on this routine when Edit routine is pressed", async () => {
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine }));

      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith(editRoutinePath(routine.id));
    });
  });

  describe("undoing the build", () => {
    it("should undo once when Undo is pressed twice in the same moment", async () => {
      await renderBuiltRoutine();

      await pressTwiceInTheSameMoment(undoButton());

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
    });

    it("should show Undo busy while it runs, and take no second press", async () => {
      const undoing = deferred<{ kind: "undone" }>();
      buildRoutineFake.undo.mockReturnValue(undoing.promise);
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(undoButton());

      const busy = await screen.findByRole("button", {
        name: ASSISTANT_CARD_WORDS.undoLabel,
        busy: true,
      });
      expect(busy).toBeBusy();
      await user.press(busy);
      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(1);
      await act(() => {
        undoing.settle({ kind: "undone" });
      });
    });
  });

  describe("goals.routine-built · undone", () => {
    async function renderUndone() {
      const user = userEvent.setup();
      await renderBuiltRoutine();
      await user.press(undoButton());
      return user;
    }

    it("should keep the card, muted, with Undone as its title and the removed line under it", async () => {
      await renderUndone();

      expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
      expect(screen.getByText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
      expect(screen.getByText(describeBuiltRoutineRemoved(routine.name))).toBeOnTheScreen();
    });

    it("should draw no days, no link and no Undo on the Undone card", async () => {
      await renderUndone();

      expect(screen.queryByRole("heading", { name: "Monday · Upper" })).not.toBeOnTheScreen();
      expect(screen.queryByText("Dumbbell Bench Press")).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine }),
      ).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
      ).not.toBeOnTheScreen();
    });

    it("should say there is no routine under the card, and offer Build my routine and Done", async () => {
      await renderUndone();

      expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoneBody)).toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
      expect(doneButton()).toBeEnabled();
    });

    it("should announce the Undone title and the line", async () => {
      await renderUndone();

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        `${ASSISTANT_CARD_WORDS.undoneTitle}. ${BUILT_ROUTINE_SCREEN.undoneBody}`,
      );
    });

    it("should leave the flow when Done is pressed, and when the Android back button is pressed", async () => {
      const user = await renderUndone();

      await user.press(doneButton());
      expect(await pressAndroidBackButton()).toBe(true);

      expect(routerMock.dismissTo).toHaveBeenCalledTimes(2);
      expect(routerMock.dismissTo).toHaveBeenCalledWith(trainPath());
      expect(routerMock.parentGoBack).not.toHaveBeenCalled();
    });

    it("should build again and return to the built routine when Build my routine is pressed", async () => {
      const user = await renderUndone();

      await user.press(buildButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();
      expect(undoButton()).toBeEnabled();
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
      expect(doneButton()).toBeEnabled();
    });

    it("should build once when Build my routine is pressed twice in the same moment", async () => {
      await renderUndone();

      await pressTwiceInTheSameMoment(buildButton());

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(1);
    });

    it("should keep Build my routine busy while it builds, and never ready again under the built routine", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = await renderUndone();

      await user.press(buildButton());

      expect(
        await screen.findByRole("button", {
          name: GOAL_ROUTINE_ACTIONS.buildMyRoutine,
          busy: true,
        }),
      ).toBeBusy();
      await act(() => {
        building.settle({ kind: "built", routine, replacedRoutineId: null });
      });
      expect(
        screen.queryByRole("button", { name: GOAL_ROUTINE_ACTIONS.buildMyRoutine }),
      ).not.toBeOnTheScreen();
    });

    it("should draw each footer button as a new view, so a busy state is not carried over to the next button", async () => {
      const user = userEvent.setup();
      await renderBuiltRoutine();
      const doneBeforeUndo = doneButton();
      await user.press(undoButton());
      const buildAgain = buildButton();
      const doneAfterUndo = doneButton();

      await user.press(buildAgain);

      expect(doneAfterUndo).not.toBe(doneBeforeUndo);
      expect(doneButton()).not.toBe(buildAgain);
      expect(doneButton()).not.toBe(doneAfterUndo);
      expect(doneButton()).not.toBeBusy();
    });

    it("should stay on the Undone card, with the button ready to press again, when the build does not land", async () => {
      buildRoutineFake.build.mockResolvedValue({ kind: "failed" });
      const user = await renderUndone();

      await user.press(buildButton());

      expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
      expect(buildButton()).toBeEnabled();
      expect(buildButton()).not.toBeBusy();
    });

    it.each([
      ["failed", { kind: "failed" }],
      ["offline", { kind: "offline" }],
      ["cannot_build", { kind: "cannot_build", refusal: { reason: "no_exercises" } }],
    ] as const)(
      "should show the danger toast with Try again and leave the card and its footer, when the build is %s",
      async (_name, outcome) => {
        buildRoutineFake.build.mockResolvedValue(outcome);
        const user = await renderUndone();

        await user.press(buildButton());

        expect(await screen.findByText(TRAIN_GOAL_NO_ROUTINE.buildFailed)).toBeOnTheScreen();
        expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeOnTheScreen();
        expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
        expect(buildButton()).toBeEnabled();
        expect(buildButton()).not.toBeBusy();
        expect(doneButton()).toBeEnabled();
      },
    );

    it("should build again and return to the built routine when Try again on the toast is pressed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = await renderUndone();
      await user.press(buildButton());

      await user.press(await screen.findByRole("button", { name: RETRY_LABEL }));

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();
    });

    it("should not build a second routine when Try again is pressed after a build from the footer has landed", async () => {
      buildRoutineFake.build.mockResolvedValueOnce({ kind: "failed" });
      const user = await renderUndone();
      await user.press(buildButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      await user.press(buildButton());
      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();

      await user.press(tryAgain);

      expect(buildRoutineFake.build).toHaveBeenCalledTimes(2);
    });

    it("should keep Done disabled and the Android back button consumed while it rebuilds, and give both back after a build that does not land", async () => {
      const building = deferred<Awaited<ReturnType<typeof buildRoutineFake.build>>>();
      buildRoutineFake.build.mockReturnValue(building.promise);
      const user = await renderUndone();
      expect(doneButton()).toBeEnabled();

      await user.press(buildButton());

      expect(doneButton()).toBeDisabled();
      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.dismissTo).not.toHaveBeenCalled();
      await act(() => {
        building.settle({ kind: "failed" });
      });
      expect(doneButton()).toBeEnabled();
      expect(await pressAndroidBackButton()).toBe(true);
      expect(routerMock.dismissTo).toHaveBeenCalledTimes(1);
    });

    it("should give Done back when the rebuild throws", async () => {
      buildRoutineFake.build.mockRejectedValue(new Error("lost"));
      const user = await renderUndone();

      await user.press(buildButton());

      expect(doneButton()).toBeEnabled();
      expect(buildButton()).not.toBeBusy();
    });

    it("should not ask whether Undo is still offered when the screen is shown again", async () => {
      await renderUndone();
      buildRoutineFake.checkUndo.mockClear();

      routerMock.isFocused = false;
      await screen.rerender(screenTree());
      routerMock.isFocused = true;
      await screen.rerender(screenTree());

      expect(buildRoutineFake.checkUndo).not.toHaveBeenCalled();
    });
  });

  describe("goals.routine-built · undo-failed", () => {
    const failures = [
      ["failed", { kind: "failed" }],
      ["offline", { kind: "offline" }],
    ] as const;

    it.each(failures)(
      "should show the danger toast with Try again, and keep the card's Undo, when Undo is %s",
      async (_name, outcome) => {
        buildRoutineFake.undo.mockResolvedValue(outcome);
        const user = userEvent.setup();
        await renderBuiltRoutine();

        await user.press(undoButton());

        expect(await screen.findByText(BUILT_ROUTINE_SCREEN.undoFailed)).toBeOnTheScreen();
        expect(screen.getByRole("button", { name: RETRY_LABEL })).toBeEnabled();
        expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();
        expect(undoButton()).toBeEnabled();
        expect(undoButton()).not.toBeBusy();
      },
    );

    it("should repeat the Undo when Try again on the toast is pressed", async () => {
      buildRoutineFake.undo.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderBuiltRoutine();
      await user.press(undoButton());

      await user.press(await screen.findByRole("button", { name: RETRY_LABEL }));

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
    });

    it("should do nothing when Try again on the toast is pressed after the card's own Undo has worked", async () => {
      buildRoutineFake.undo.mockResolvedValueOnce({ kind: "failed" });
      const user = userEvent.setup();
      await renderBuiltRoutine();
      await user.press(undoButton());
      const tryAgain = await screen.findByRole("button", { name: RETRY_LABEL });
      await user.press(undoButton());
      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();

      await user.press(tryAgain);

      expect(buildRoutineFake.undo).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText(ASSISTANT_CARD_WORDS.undoneTitle)).toBeOnTheScreen();
      expect(screen.queryByText(BUILT_ROUTINE_SCREEN.undoUnavailable)).not.toBeOnTheScreen();
    });

    it("should draw no Try again on the card itself, and no toast before a press", async () => {
      await renderBuiltRoutine();

      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
      expect(screen.queryByText(BUILT_ROUTINE_SCREEN.undoFailed)).not.toBeOnTheScreen();
    });
  });

  describe("goals.routine-built · undo-unavailable", () => {
    const reasons = ["edited", "workout_in_progress", "previous_unavailable"] as const;

    it.each(reasons)(
      "should take Undo away and say it has changed when a press is refused because of %s",
      async (reason) => {
        buildRoutineFake.undo.mockResolvedValue({ kind: "unavailable", reason });
        const user = userEvent.setup();
        await renderBuiltRoutine();

        await user.press(undoButton());

        expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoUnavailable)).toBeOnTheScreen();
        expect(screen.queryByText(describeRoutineActiveSub(null))).not.toBeOnTheScreen();
        expect(
          screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
        ).not.toBeOnTheScreen();
        expect(screen.getByLabelText(activeTitle)).toBeOnTheScreen();
        expect(screen.getByRole("heading", { name: "Monday · Upper" })).toBeOnTheScreen();
        expect(
          screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine }),
        ).toBeEnabled();
        expect(doneButton()).toBeEnabled();
      },
    );

    it("should show no toast and no Try again, since it is not an error", async () => {
      buildRoutineFake.undo.mockResolvedValue({ kind: "unavailable", reason: "edited" });
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(undoButton());

      expect(screen.queryByText(BUILT_ROUTINE_SCREEN.undoFailed)).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: RETRY_LABEL })).not.toBeOnTheScreen();
    });

    it("should treat nothing to undo as the same state", async () => {
      buildRoutineFake.undo.mockResolvedValue({ kind: "nothing_to_undo" });
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(undoButton());

      expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoUnavailable)).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
      ).not.toBeOnTheScreen();
    });

    it("should draw the days as the routine is now, read again from the store", async () => {
      buildRoutineFake.undo.mockResolvedValue({ kind: "unavailable", reason: "edited" });
      const user = userEvent.setup();
      await renderBuiltRoutine();
      mockStoredRoutine = {
        ...routine,
        days: routine.days.map((day, index) =>
          index === 0
            ? {
                ...day,
                exercises: day.exercises.map((exercise) => ({ ...exercise, target_sets: 4 })),
              }
            : day,
        ),
      };

      await user.press(undoButton());

      expect(screen.getByText("4 exercises · 16 sets · about 50 min")).toBeOnTheScreen();
      expect(screen.getAllByText("4 exercises · 12 sets · about 40 min")).toHaveLength(2);
    });

    it("should announce the line that replaces the subtitle", async () => {
      buildRoutineFake.undo.mockResolvedValue({ kind: "unavailable", reason: "edited" });
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(undoButton());

      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        BUILT_ROUTINE_SCREEN.undoUnavailable,
      );
    });
  });

  describe("goals.routine-built · undo-other-active", () => {
    it("should say the routine was built from the goal, with the other active line and no Undo", async () => {
      buildRoutineFake.undo.mockResolvedValue({ kind: "unavailable", reason: "other_active" });
      const user = userEvent.setup();
      await renderBuiltRoutine();

      await user.press(undoButton());

      const title = describeBuiltFromGoal(routine.name);
      expect(screen.getByLabelText(title)).toBeOnTheScreen();
      expect(screen.getByText(title)).toBeOnTheScreen();
      expect(screen.getByText(BUILT_ROUTINE_SCREEN.otherActive)).toBeOnTheScreen();
      expect(screen.queryByText(activeTitle)).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
      ).not.toBeOnTheScreen();
      expect(screen.getByRole("heading", { name: "Monday · Upper" })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: GOAL_ROUTINE_ACTIONS.editRoutine })).toBeEnabled();
      expect(doneButton()).toBeEnabled();
      expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
        BUILT_ROUTINE_SCREEN.otherActive,
      );
    });
  });

  describe("when the screen is shown again, as on coming back from the editor", () => {
    async function comeBack() {
      routerMock.isFocused = false;
      await screen.rerender(screenTree());
      routerMock.isFocused = true;
      await screen.rerender(screenTree());
    }

    it("should ask whether Undo is still offered each time the screen is focused", async () => {
      await renderBuiltRoutine();
      expect(buildRoutineFake.checkUndo).toHaveBeenCalledTimes(1);

      await comeBack();

      expect(buildRoutineFake.checkUndo).toHaveBeenCalledTimes(2);
    });

    it.each([["edited"], ["workout_in_progress"], ["previous_unavailable"]] as const)(
      "should show the undo-unavailable state at once when the check says %s",
      async (reason) => {
        await renderBuiltRoutine();
        buildRoutineFake.checkUndo.mockResolvedValue({ kind: "unavailable", reason });

        await comeBack();

        expect(screen.getByText(BUILT_ROUTINE_SCREEN.undoUnavailable)).toBeOnTheScreen();
        expect(
          screen.queryByRole("button", { name: ASSISTANT_CARD_WORDS.undoLabel }),
        ).not.toBeOnTheScreen();
        expect(buildRoutineFake.undo).not.toHaveBeenCalled();
      },
    );

    it("should show the undo-other-active state at once when the check says another routine is active", async () => {
      await renderBuiltRoutine();
      buildRoutineFake.checkUndo.mockResolvedValue({ kind: "unavailable", reason: "other_active" });

      await comeBack();

      expect(screen.getByText(describeBuiltFromGoal(routine.name))).toBeOnTheScreen();
      expect(screen.getByText(BUILT_ROUTINE_SCREEN.otherActive)).toBeOnTheScreen();
    });

    it.each([
      ["available", { kind: "available" }],
      ["offline", { kind: "offline" }],
      ["failed", { kind: "failed" }],
    ] as const)("should keep Undo as it is when the check says %s", async (_name, check) => {
      await renderBuiltRoutine();
      buildRoutineFake.checkUndo.mockResolvedValue(check);

      await comeBack();

      expect(undoButton()).toBeEnabled();
      expect(screen.getByText(describeRoutineActiveSub(null))).toBeOnTheScreen();
    });

    it("should show the days as the routine is now", async () => {
      await renderBuiltRoutine();
      mockStoredRoutine = {
        ...routine,
        days: routine.days.slice(0, 1).map((day) => ({
          ...day,
          exercises: day.exercises.slice(0, 2),
        })),
      };
      buildRoutineFake.checkUndo.mockResolvedValue({ kind: "unavailable", reason: "edited" });

      await comeBack();

      expect(screen.getByText("2 exercises · 6 sets · about 20 min")).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "Wednesday · Lower" })).not.toBeOnTheScreen();
    });
  });
});
