import { KeyLowProvider } from "@keylow/api-client";
import { onlineManager } from "@tanstack/react-query";
import {
  act,
  cleanup,
  render,
  screen,
  userEvent,
  waitFor,
  within,
} from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { setUpTests } from "react-native-reanimated";

import TrainRoute from "../app/(tabs)/train/index";
import { ToastProvider } from "../components/ui";
import { ThemeProvider } from "../lib/theme";
import { buildFake, builtRoutine, holdAnswer, resetBuildFake } from "./support/buildRoutineFake";
import { createDiaryQueryClient, diaryBackend } from "./support/diaryBackend";
import { resetRouterMock, routerMock } from "./support/expoRouterMock";
import { compileKitStyles } from "./support/kitStyles";
import { registerAppStyles } from "./support/nativeWindStyles";
import { pressTwiceInTheSameMoment } from "./support/sameTickPress";
import {
  activeRoutine,
  resetTrainBackend,
  trainBackend,
  trainClient,
} from "./support/trainBackend";
import { storedGoalRow } from "./support/trainingGoalsRead";
import { installVirtualClock } from "./support/virtualClock";

import type { BuildOutcome, UndoOutcome } from "@keylow/api-client";
import type { QueryClient } from "@tanstack/react-query";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("./support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
// 17:55 in London on Thursday 15 October 2026, which is BST.
const mockNow = new Date("2026-10-15T16:55:00Z");
jest.mock("../lib/useNow", () => ({ useNow: () => mockNow }));
jest.mock("@keylow/api-client", () =>
  jest
    .requireActual<typeof import("./support/buildRoutineFake")>("./support/buildRoutineFake")
    .apiClientWithBuildFake(),
);

// The streak card reads the streak stats, which this file is not about. It only has to be there, above the notice.
jest.mock("../components/TrainScreen/TrainStreakCard", () => ({
  TrainStreakCard: () =>
    jest
      .requireActual<typeof import("react")>("react")
      .createElement(
        jest.requireActual<typeof import("react-native")>("react-native").Text,
        null,
        "The streak card stands here",
      ),
}));

setUpTests();

// The boards' invented person: 3 days a week, 45 minutes a session.
const boardGoalRow = { ...storedGoalRow, days_per_week: 3, session_minutes: 45 };
const built: BuildOutcome = { kind: "built", routine: builtRoutine, replacedRoutineId: null };
const noticeTitle = "Your routine is set";
const noticeSubtitle = "Upper lower and full body is your active routine";
const unavailableLine = "It has changed since it was built, so Undo is no longer offered.";
const otherActiveTitle = "Upper lower and full body was built from your goal";
const otherActiveLine = "Another routine is active now, so Undo is no longer offered.";

let queryClient: QueryClient;

function tree() {
  return (
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={trainClient} queryClient={queryClient}>
        <ToastProvider>
          <TrainRoute />
        </ToastProvider>
      </KeyLowProvider>
    </ThemeProvider>
  );
}

async function renderTrain() {
  queryClient = createDiaryQueryClient();
  return render(tree());
}

/** The routine exists in the backend once the build says so, as the database does. */
function buildsTheRoutine() {
  buildFake.build.mockImplementation(() => {
    trainBackend.routine = activeRoutine;
    return Promise.resolve(built);
  });
}

async function openGoalCard() {
  diaryBackend.trainingGoals = [boardGoalRow];
  const view = await renderTrain();
  await screen.findByRole("heading", { name: "Your goal is set" });
  return view;
}

async function buildFromTheGoalCard() {
  const user = userEvent.setup();
  await user.press(screen.getByRole("button", { name: "Build my routine" }));
  await screen.findByText(noticeTitle);
  return user;
}

describe("the Train tab after a routine is built from its card", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", [
      "components/TrainScreen",
      "components/TodayCard",
      "components/PlanWeekStrip",
      "components/ui",
      "app",
    ]);
  });

  beforeEach(() => {
    installVirtualClock({ now: mockNow });
    registerAppStyles(kitStyles);
    resetRouterMock();
    resetTrainBackend();
    resetBuildFake();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
    await act(() => {
      onlineManager.setOnline(true);
    });
    queryClient.clear();
    jest.useRealTimers();
  });

  describe("the notice", () => {
    it("should say the routine is set, with Undo and Edit routine, between the streak card and the Today card", async () => {
      buildsTheRoutine();
      await openGoalCard();

      await buildFromTheGoalCard();

      // A region that is not `accessible` (so its buttons stay reachable) is not in the role query, and the
      // repo's tests find a card's region by its label.
      const notice = screen.getByLabelText(noticeTitle);
      expect(within(notice).getByText(noticeSubtitle)).toBeOnTheScreen();
      expect(within(notice).getByRole("button", { name: "Undo" })).toBeOnTheScreen();
      expect(within(notice).getByRole("button", { name: "Edit routine" })).toBeOnTheScreen();
      expect(await screen.findByLabelText("Today")).toBeOnTheScreen();
      const where = JSON.stringify(screen.toJSON());
      expect(where.indexOf("The streak card stands here")).toBeGreaterThan(-1);
      expect(where.indexOf(noticeTitle)).toBeGreaterThan(
        where.indexOf("The streak card stands here"),
      );
      expect(where.indexOf('"aria-label":"Today"')).toBeGreaterThan(where.indexOf(noticeTitle));
    });

    it("should sit between the streak card and the rest day card when the routine lands on a rest day", async () => {
      // The golden Thursday is weekday 3, so a routine with a Monday day only leaves today free.
      const mondayOnly = {
        ...activeRoutine,
        routine_days: [
          {
            id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            name: "Legs",
            position: 0,
            weekday: 0,
            routine_exercises: [],
          },
        ],
      };
      buildFake.build.mockImplementation(() => {
        trainBackend.routine = mondayOnly;
        return Promise.resolve(built);
      });
      await openGoalCard();

      await buildFromTheGoalCard();

      expect(await screen.findByRole("heading", { name: "Rest day" })).toBeOnTheScreen();
      const where = JSON.stringify(screen.toJSON());
      expect(where.indexOf(noticeTitle)).toBeGreaterThan(
        where.indexOf("The streak card stands here"),
      );
      expect(where.indexOf("Rest day")).toBeGreaterThan(where.indexOf(noticeTitle));
    });

    it("should be read out once by a screen reader when it appears", async () => {
      buildsTheRoutine();
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      announce.mockClear();
      await openGoalCard();

      await buildFromTheGoalCard();

      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(noticeTitle);
    });

    it("should stay, with no time out", async () => {
      buildsTheRoutine();
      await openGoalCard();
      await buildFromTheGoalCard();

      await act(() => jest.advanceTimersByTimeAsync(60_000));

      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
    });

    it("should show today's card in place of the goal card once the home has read the routine", async () => {
      buildsTheRoutine();
      await openGoalCard();

      await buildFromTheGoalCard();

      await waitFor(() => {
        expect(screen.queryByRole("heading", { name: "Your goal is set" })).toBeNull();
      });
      expect(await screen.findByLabelText("Today")).toBeOnTheScreen();
    });

    it("should show it above No routine yet too, then today's card", async () => {
      trainBackend.sessions = [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }];
      diaryBackend.trainingGoals = [boardGoalRow];
      buildsTheRoutine();
      await renderTrain();
      await screen.findByRole("heading", { name: "No routine yet" });

      await buildFromTheGoalCard();

      expect(await screen.findByLabelText("Today")).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "No routine yet" })).toBeNull();
    });

    it("should go when the Train tab loses focus, and not come back with it", async () => {
      buildsTheRoutine();
      const view = await openGoalCard();
      await buildFromTheGoalCard();

      routerMock.isFocused = false;
      await view.rerender(tree());
      routerMock.isFocused = true;
      await view.rerender(tree());

      expect(screen.queryByText(noticeTitle)).toBeNull();
    });

    it("should not appear when the tab lost focus while the build was under way", async () => {
      const building = holdAnswer<BuildOutcome>();
      buildFake.build.mockReturnValue(building.promise);
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      const view = await openGoalCard();
      announce.mockClear();
      await userEvent.setup().press(screen.getByRole("button", { name: "Build my routine" }));
      routerMock.isFocused = false;
      await view.rerender(tree());

      await act(() => {
        building.settle(built);
      });
      routerMock.isFocused = true;
      await view.rerender(tree());

      expect(screen.queryByText(noticeTitle)).toBeNull();
      expect(announce).not.toHaveBeenCalled();
    });
  });

  describe("while the home has not yet read the routine that was built", () => {
    /** The build answers `built`, and the backend still holds no routine, as the home does until it refetches. */
    function buildsBeforeTheHomeReadsIt() {
      buildFake.build.mockResolvedValue(built);
    }

    it("should keep the goal card busy under the notice, with the other two buttons dimmed", async () => {
      buildsBeforeTheHomeReadsIt();
      await openGoalCard();

      await buildFromTheGoalCard();

      expect(screen.getByRole("button", { name: "Building your routine" })).toBeBusy();
      expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
      expect(screen.getByRole("button", { name: "Log a session" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Create my own routine" })).toBeDisabled();
    });

    it("should keep No routine yet busy under the notice, with the other two buttons dimmed", async () => {
      trainBackend.sessions = [{ id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }];
      diaryBackend.trainingGoals = [boardGoalRow];
      buildsBeforeTheHomeReadsIt();
      await renderTrain();
      await screen.findByRole("heading", { name: "No routine yet" });

      await buildFromTheGoalCard();

      expect(screen.getByRole("button", { name: "Building your routine" })).toBeBusy();
      expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
      expect(screen.getByRole("button", { name: "Create routine" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Log a session anyway" })).toBeDisabled();
    });

    it("should swap the card for today's card, with the notice kept, once the home reads the routine", async () => {
      buildsBeforeTheHomeReadsIt();
      await openGoalCard();
      await buildFromTheGoalCard();

      trainBackend.routine = activeRoutine;
      await act(() => queryClient.invalidateQueries());

      expect(await screen.findByLabelText("Today")).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "Your goal is set" })).toBeNull();
      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
    });

    it("should return the card to ready when Undo answers in that window", async () => {
      buildsBeforeTheHomeReadsIt();
      buildFake.undo.mockResolvedValue({ kind: "undone" });
      await openGoalCard();
      const user = await buildFromTheGoalCard();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      await waitFor(() => {
        expect(screen.queryByText(noticeTitle)).toBeNull();
      });
      expect(await screen.findByRole("button", { name: "Build my routine" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Log a session" })).toBeEnabled();
    });

    it("should return the card to ready when the tab loses focus in that window", async () => {
      buildsBeforeTheHomeReadsIt();
      const view = await openGoalCard();
      await buildFromTheGoalCard();

      routerMock.isFocused = false;
      await view.rerender(tree());

      expect(await screen.findByRole("button", { name: "Build my routine" })).toBeEnabled();
    });
  });

  describe("Edit routine", () => {
    it("should open the editor on the new routine over the routines list, and take the notice away", async () => {
      buildsTheRoutine();
      await openGoalCard();
      const user = await buildFromTheGoalCard();

      await user.press(screen.getByRole("button", { name: "Edit routine" }));

      expect(routerMock.push.mock.calls).toEqual([
        ["/train/routines"],
        [`/train/routines/${builtRoutine.id}`],
      ]);
      expect(screen.queryByText(noticeTitle)).toBeNull();
    });
  });

  describe("Edit routine while another screen is already opening", () => {
    it("should keep the notice when the editor is not opened, so it can be pressed again", async () => {
      buildsTheRoutine();
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      await user.press(await screen.findByRole("button", { name: "Routines" }));

      await user.press(screen.getByRole("button", { name: "Edit routine" }));

      expect(routerMock.push.mock.calls).toEqual([["/train/routines"]]);
      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
    });
  });

  describe("Undo", () => {
    it("should take the routine back, remove the notice, say Undone and show the goal card again", async () => {
      buildsTheRoutine();
      buildFake.undo.mockImplementation(() => {
        trainBackend.routine = null;
        return Promise.resolve({ kind: "undone" });
      });
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      announce.mockClear();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      await waitFor(() => {
        expect(screen.queryByText(noticeTitle)).toBeNull();
      });
      expect(announce).toHaveBeenCalledWith("Undone");
      expect(await screen.findByRole("heading", { name: "Your goal is set" })).toBeOnTheScreen();
    });

    it("should show Undo busy while it runs, and undo once when pressed twice in the same moment", async () => {
      buildsTheRoutine();
      const undoing = holdAnswer<UndoOutcome>();
      buildFake.undo.mockReturnValue(undoing.promise);
      await openGoalCard();
      await buildFromTheGoalCard();

      await pressTwiceInTheSameMoment(screen.getByRole("button", { name: "Undo" }));

      expect(await screen.findByRole("button", { name: "Undo" })).toBeBusy();
      await act(() => {
        undoing.settle({ kind: "unavailable", reason: "other_active" });
      });
      expect(buildFake.undo).toHaveBeenCalledTimes(1);
    });

    it("should keep the notice and show the danger toast with Try again when it fails, and repeat it from Try again", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValueOnce({ kind: "failed" });
      await openGoalCard();
      const user = await buildFromTheGoalCard();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      expect(
        await screen.findByRole("status", {
          name: "Undo did not go through, your routine is still active",
        }),
      ).toBeOnTheScreen();
      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
      buildFake.undo.mockResolvedValueOnce({ kind: "unavailable", reason: "edited" });

      await user.press(screen.getByRole("button", { name: "Try again" }));

      expect(buildFake.undo).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(unavailableLine)).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    });

    it("should keep the notice and show the same toast when the phone is offline", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValue({ kind: "offline" });
      await openGoalCard();
      const user = await buildFromTheGoalCard();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      expect(
        await screen.findByRole("status", {
          name: "Undo did not go through, your routine is still active",
        }),
      ).toBeOnTheScreen();
      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
    });

    it.each([["edited"], ["workout_in_progress"], ["previous_unavailable"]] as const)(
      "should keep the notice, take Undo away and say why when it is refused as %s",
      async (reason) => {
        buildsTheRoutine();
        buildFake.undo.mockResolvedValue({ kind: "unavailable", reason });
        const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
        await openGoalCard();
        const user = await buildFromTheGoalCard();
        announce.mockClear();

        await user.press(screen.getByRole("button", { name: "Undo" }));

        const notice = await screen.findByLabelText(noticeTitle);
        expect(within(notice).getByText(unavailableLine)).toBeOnTheScreen();
        expect(within(notice).queryByText(noticeSubtitle)).toBeNull();
        expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
        expect(within(notice).getByRole("button", { name: "Edit routine" })).toBeOnTheScreen();
        expect(announce).toHaveBeenCalledTimes(1);
        expect(announce).toHaveBeenCalledWith(unavailableLine);
        expect(screen.queryByRole("status", { name: /Undo did not go through/ })).toBeNull();
      },
    );

    it("should retitle the notice and say another routine is active when that is why Undo is refused", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValue({ kind: "unavailable", reason: "other_active" });
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      announce.mockClear();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      const notice = await screen.findByLabelText(otherActiveTitle);
      expect(within(notice).getByText(otherActiveTitle)).toBeOnTheScreen();
      expect(within(notice).getByText(otherActiveLine)).toBeOnTheScreen();
      expect(screen.queryByText(noticeTitle)).toBeNull();
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
      expect(within(notice).getByRole("button", { name: "Edit routine" })).toBeOnTheScreen();
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(otherActiveLine);
      // The home is refreshed after the refusal, and the Today card stands under the notice as before.
      expect(await screen.findByLabelText("Today")).toBeOnTheScreen();
    });

    it("should remove the notice with no line, no toast and no announcement when there is nothing to undo", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValue({ kind: "nothing_to_undo" });
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      announce.mockClear();

      await user.press(screen.getByRole("button", { name: "Undo" }));

      await waitFor(() => {
        expect(screen.queryByText(noticeTitle)).toBeNull();
      });
      expect(screen.queryByText(unavailableLine)).toBeNull();
      expect(screen.queryByText(otherActiveLine)).toBeNull();
      expect(screen.queryByRole("status", { name: /Undo did not go through/ })).toBeNull();
      expect(announce).not.toHaveBeenCalled();
    });

    it("should still take the notice away with Edit routine after a refusal", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValue({ kind: "unavailable", reason: "edited" });
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      await user.press(screen.getByRole("button", { name: "Undo" }));
      await screen.findByText(unavailableLine);

      await user.press(screen.getByRole("button", { name: "Edit routine" }));

      expect(screen.queryByText(noticeTitle)).toBeNull();
      expect(screen.queryByText(unavailableLine)).toBeNull();
    });

    it("should do nothing when the Try again of an earlier failure is pressed after the card refused Undo", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValueOnce({ kind: "failed" });
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      await user.press(screen.getByRole("button", { name: "Undo" }));
      const tryAgain = await screen.findByRole("button", { name: "Try again" });
      buildFake.undo.mockResolvedValueOnce({ kind: "unavailable", reason: "edited" });
      await user.press(screen.getByRole("button", { name: "Undo" }));
      await screen.findByText(unavailableLine);
      announce.mockClear();

      await user.press(tryAgain);

      expect(buildFake.undo).toHaveBeenCalledTimes(2);
      expect(announce).not.toHaveBeenCalled();
    });

    it("should show nothing and announce nothing when a refusal arrives after Edit routine", async () => {
      buildsTheRoutine();
      const undoing = holdAnswer<UndoOutcome>();
      buildFake.undo.mockReturnValue(undoing.promise);
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await openGoalCard();
      const user = await buildFromTheGoalCard();
      await user.press(screen.getByRole("button", { name: "Undo" }));
      await user.press(screen.getByRole("button", { name: "Edit routine" }));
      announce.mockClear();

      await act(() => {
        undoing.settle({ kind: "unavailable", reason: "edited" });
      });

      expect(screen.queryByText(unavailableLine)).toBeNull();
      expect(screen.queryByText(noticeTitle)).toBeNull();
      expect(announce).not.toHaveBeenCalled();
    });

    it("should take the refused notice away when the tab loses focus", async () => {
      buildsTheRoutine();
      buildFake.undo.mockResolvedValue({ kind: "unavailable", reason: "edited" });
      const view = await openGoalCard();
      const user = await buildFromTheGoalCard();
      await user.press(screen.getByRole("button", { name: "Undo" }));
      await screen.findByText(unavailableLine);

      routerMock.isFocused = false;
      await view.rerender(tree());
      routerMock.isFocused = true;
      await view.rerender(tree());

      expect(screen.queryByText(unavailableLine)).toBeNull();
      expect(screen.queryByText(noticeTitle)).toBeNull();
    });
  });

  describe("a build that fails from the card", () => {
    it("should show the danger toast with Try again, and build again from it, once", async () => {
      buildFake.build.mockResolvedValueOnce({ kind: "failed" });
      await openGoalCard();
      const user = userEvent.setup();
      await user.press(screen.getByRole("button", { name: "Build my routine" }));
      expect(
        await screen.findByRole("status", { name: "Your routine was not built, nothing changed" }),
      ).toBeOnTheScreen();
      buildsTheRoutine();

      await pressTwiceInTheSameMoment(screen.getByRole("button", { name: "Try again" }));

      expect(await screen.findByText(noticeTitle)).toBeOnTheScreen();
      expect(buildFake.build).toHaveBeenCalledTimes(2);
    });
  });

  describe("Try again on a toast that outlived a later build", () => {
    it("should build nothing more when the toast's Try again is pressed after the card built the routine", async () => {
      buildFake.build.mockResolvedValueOnce({ kind: "failed" });
      await openGoalCard();
      const user = userEvent.setup();
      await user.press(screen.getByRole("button", { name: "Build my routine" }));
      const tryAgain = await screen.findByRole("button", { name: "Try again" });
      buildsTheRoutine();
      await user.press(screen.getByRole("button", { name: "Build my routine" }));
      await screen.findByText(noticeTitle);

      await user.press(tryAgain);

      expect(buildFake.build).toHaveBeenCalledTimes(2);
      expect(screen.getByText(noticeTitle)).toBeOnTheScreen();
      expect(
        screen.queryByRole("status", { name: "Your routine was not built, nothing changed" }),
      ).toBeNull();
    });
  });

  describe("Change my answers on the cannot build card", () => {
    it("should open the questions at What can you use?", async () => {
      buildFake.build.mockResolvedValue({
        kind: "cannot_build",
        refusal: { reason: "no_equipment" },
      });
      await openGoalCard();
      const user = userEvent.setup();
      await user.press(screen.getByRole("button", { name: "Build my routine" }));

      await user.press(await screen.findByRole("button", { name: "Change my answers" }));

      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith("/goal/5");
    });
  });
});
