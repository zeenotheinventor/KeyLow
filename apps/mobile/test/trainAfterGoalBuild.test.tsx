import { KeyLowProvider } from "@keylow/api-client";
import { createClient } from "@supabase/supabase-js";
import { act, cleanup, render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { buildRoutineFromGoal } from "../../../packages/api-client/src/repos/goalRoutine";
import { GoalRoutineBuildProvider, useGoalRoutineBuild } from "../components/GoalQuestionnaire";
import { TrainScreen } from "../components/TrainScreen";
import { ThemeProvider } from "../lib/theme";
import { builtRoutineFixture } from "./support/buildRoutineFromGoalFake";
import { diaryBackend, createDiaryQueryClient } from "./support/diaryBackend";
import { compileKitStyles } from "./support/kitStyles";
import { registerAppStyles } from "./support/nativeWindStyles";
import { activeRoutine, resetTrainBackend, trainBackend, trainFetch } from "./support/trainBackend";
import { storedGoalRow } from "./support/trainingGoalsRead";

import type { Database } from "@keylow/api-client";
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
// The real hook runs. Only the database write it makes is stood in for: the routine now exists in the fake
// database, active, as it does once the build has landed.
jest.mock("../../../packages/api-client/src/repos/goalRoutine", () => ({
  ...jest.requireActual<object>("../../../packages/api-client/src/repos/goalRoutine"),
  buildRoutineFromGoal: jest.fn(),
  undoRoutineFromGoal: jest.fn(),
}));

setUpTests();

const boardGoalRow = { ...storedGoalRow, days_per_week: 3, session_minutes: 45 };

let queryClient: QueryClient;
/** The refetches the invalidation started, which wait here until the test lets them land. */
let heldRefetches: (() => void)[] = [];

function isActiveRoutineRefetch(input: string | URL | Request): boolean {
  const address = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return (
    new URL(address).pathname.endsWith("/routines") &&
    queryClient.getQueryState(["training", "active-routine"])?.isInvalidated === true
  );
}

/** A client over the fake database that holds the read an invalidation of the active routine starts. */
const holdingClient = createClient<Database>("http://localhost:54321", "anon-key", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (input, init) =>
      isActiveRoutineRefetch(input)
        ? new Promise<Response>((resolve) => {
            heldRefetches.push(() => {
              void trainFetch(input, init).then(resolve);
            });
          })
        : trainFetch(input, init),
  },
});

/** What the goal flow's last screen does: builds from the goal. Done only leaves the screen, so Train is still mounted under it. */
function BuildFromTheGoalFlow() {
  const { build } = useGoalRoutineBuild();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        void build();
      }}
    >
      <Text>Run the goal flow build</Text>
    </Pressable>
  );
}

async function renderTrainWithTheGoalFlow() {
  queryClient = createDiaryQueryClient();
  await render(
    <ThemeProvider fixedPreference="dark">
      <KeyLowProvider client={holdingClient} queryClient={queryClient}>
        <GoalRoutineBuildProvider>
          <TrainScreen
            routineNotices={{ onFailure: jest.fn() }}
            onLogSession={jest.fn()}
            onCreateRoutine={jest.fn()}
            onChangeAnswers={jest.fn()}
            onOpenRoutines={jest.fn()}
            onSetGoal={jest.fn()}
          />
          <BuildFromTheGoalFlow />
        </GoalRoutineBuildProvider>
      </KeyLowProvider>
    </ThemeProvider>,
  );
  return userEvent.setup();
}

describe("the Train home after a routine is built from the goal flow", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles("", ["components/TrainScreen", "app"]);
  });

  beforeEach(() => {
    registerAppStyles(kitStyles);
    resetTrainBackend();
    heldRefetches = [];
    diaryBackend.trainingGoals = [boardGoalRow];
    jest.mocked(buildRoutineFromGoal).mockImplementation(() => {
      trainBackend.routine = activeRoutine;
      return Promise.resolve({
        kind: "built",
        routine: { ...builtRoutineFixture(), id: String(activeRoutine["id"]) },
        previousActiveRoutineId: null,
        fingerprint: "fingerprint",
      });
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanup();
    queryClient.clear();
  });

  it("should not draw Build my routine at any point while the refetch of the active routine is held", async () => {
    const user = await renderTrainWithTheGoalFlow();
    await screen.findByRole("heading", { name: "Your goal is set" });

    await user.press(screen.getByRole("button", { name: "Run the goal flow build" }));
    await waitFor(() => {
      expect(heldRefetches).toHaveLength(1);
    });

    expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your goal is set" })).toBeNull();

    await act(() => {
      heldRefetches.forEach((release) => {
        release();
      });
    });

    expect(screen.queryByRole("button", { name: "Build my routine" })).toBeNull();
  });
});
