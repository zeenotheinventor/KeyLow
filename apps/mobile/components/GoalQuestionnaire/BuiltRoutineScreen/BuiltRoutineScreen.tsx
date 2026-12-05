import { useRoutine } from "@keylow/api-client";
import {
  ASSISTANT_CARD_WORDS,
  BUILT_ROUTINE_SCREEN,
  describeBuiltFromGoal,
  describeBuiltRoutineRemoved,
  describeReplacedRoutine,
  describeRoutineActiveSub,
  describeRoutineActiveTitle,
  describeRoutineActiveUndone,
  GOAL_ROUTINE_ACTIONS,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
} from "@keylow/core/copy";
import { useFocusEffect, useRouter } from "expo-router";
import { vars } from "nativewind";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, BackHandler, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { describeBuiltRoutineDays } from "./describeBuiltRoutineDays";
import { editRoutinePath } from "../../../lib/routineRoutes";
import { AssistantActionCard, Button, SheetHeader, Text, useToast } from "../../ui";
import { GoalScreenFooter } from "../GoalScreenFooter";
import { useGoalRoutineBuild } from "../useGoalRoutineBuild";
import { useLeaveGoalFlowForTrain } from "../useLeaveGoalFlowForTrain";

import type { BuiltRoutineScreenProps, BuiltRoutineView } from "./types";

/**
 * "Your routine", where the goal flow lands once a routine is built from the goal. The routine is saved and
 * active when the screen opens, and nothing on it asks for a confirmation. It is the assistant's routine card
 * with every day open and each exercise on one line, Undo at the end of the title line and Edit routine as the
 * card's last row, over a fixed Done. Undo stays for as long as the screen is open and the routine has not
 * changed. After it the card stays, muted, as Undone, with Build my routine to build the same routine again.
 * When Undo can no longer be offered, because the routine changed, a workout started or the earlier routine
 * is gone, its place is taken by a line, and when another routine was made active the title says this one was
 * built from the goal. Coming back from the editor asks again, before any press. A failed Undo is the danger
 * toast with Try again. There is no back button: Done leaves the flow, and so does the Android back button.
 * Built over an active routine, the line under the title says which routine it took over from and that it is
 * kept under Routines. Undo then makes that routine active again: the card says so under Undone, nothing says
 * the person has no routine, and Done is the only button, since there is no week to build again.
 * Nothing a routine holds reaches a log or a report from here.
 */
export function BuiltRoutineScreen({ routine: builtRoutine }: BuiltRoutineScreenProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const leaveForTrain = useLeaveGoalFlowForTrain();
  const { build, undo, checkUndo, isUndoing, replacedRoutineId } = useGoalRoutineBuild();
  // The routine as it is stored now, so an edit shows. Until it is read, the routine the build made.
  const storedRoutine = useRoutine(builtRoutine.id);
  const routine = storedRoutine.data ?? builtRoutine;
  // The routine this one took over from, when there was one: its name is read from the stored routine, and
  // until it is read the screen says nothing about it, so no wrong name is drawn.
  const earlierRoutine = useRoutine(replacedRoutineId ?? undefined);
  const isReplacing = replacedRoutineId !== null;
  const earlierName = isReplacing ? (earlierRoutine.data?.name ?? null) : null;
  const [view, setView] = useState<BuiltRoutineView>("built");
  const [isRebuilding, setIsRebuilding] = useState(false);
  // Set by the first press, so a second press in the same moment does not undo or build twice.
  const isUndoRunning = useRef(false);
  const isBuildRunning = useRef(false);
  // The view as it is now, for a toast's Try again, which was made under an older one.
  const currentView = useRef(view);
  // A toast outlives this screen by up to 5 seconds and keeps its closure, so its Try again asks this first.
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  useEffect(() => {
    currentView.current = view;
  }, [view]);

  const activeTitle = describeRoutineActiveTitle(routine.name);
  // After Undo over an earlier routine, that routine is active again, so the card says so and no line under
  // it says the person has none.
  const undoneLine = isReplacing
    ? [
        ASSISTANT_CARD_WORDS.undoneTitle,
        earlierName === null ? null : describeRoutineActiveUndone(earlierName),
      ]
        .filter((part) => part !== null)
        .join(". ")
    : `${ASSISTANT_CARD_WORDS.undoneTitle}. ${BUILT_ROUTINE_SCREEN.undoneBody}`;
  const spoken: Record<BuiltRoutineView, string> = {
    built: activeTitle,
    undone: undoneLine,
    unavailable: BUILT_ROUTINE_SCREEN.undoUnavailable,
    other_active: BUILT_ROUTINE_SCREEN.otherActive,
  };

  // A screen reader hears each state as it arrives: the card's title when the screen opens, then the line
  // that took Undo's place, or the Undone card and its line.
  const announcement = spoken[view];
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [announcement]);

  // The Android back button does what Done does.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        // While Build my routine rebuilds the press is taken and does nothing, as Done is dimmed.
        if (!isRebuilding) {
          leaveForTrain();
        }
        return true;
      });
      return () => {
        subscription.remove();
      };
    }, [leaveForTrain, isRebuilding]),
  );

  // Coming back from the editor asks the questions Undo asks, so Undo is gone before any press when the
  // routine was edited there. A connection that fails, or has gone, keeps Undo as it is.
  useFocusEffect(
    useCallback(() => {
      if (view !== "built") {
        return undefined;
      }
      let isCurrent = true;
      void checkUndo().then((check) => {
        if (isCurrent && check.kind === "unavailable") {
          setView(check.reason === "other_active" ? "other_active" : "unavailable");
        }
      });
      return () => {
        isCurrent = false;
      };
    }, [checkUndo, view]),
  );

  async function handleUndo() {
    // Try again on an older toast does nothing once the view has moved on, as after Undo worked from the card.
    if (isUndoRunning.current || currentView.current !== "built") {
      return;
    }
    isUndoRunning.current = true;
    let isDone = false;
    try {
      const outcome = await undo();
      if (outcome.kind === "undone") {
        setView("undone");
        isDone = true;
      } else if (outcome.kind === "unavailable") {
        setView(outcome.reason === "other_active" ? "other_active" : "unavailable");
        isDone = true;
      } else if (outcome.kind === "nothing_to_undo") {
        // Cannot happen here, the screen only opens after a build, and it is the same state as a changed routine.
        setView("unavailable");
        isDone = true;
      }
    } catch {
      // The hook answers with outcomes, so a throw is a failed Undo.
    }
    isUndoRunning.current = false;
    if (!isDone) {
      toast.show({
        message: BUILT_ROUTINE_SCREEN.undoFailed,
        tone: "danger",
        actionLabel: RETRY_LABEL,
        onAction: () => {
          if (!isMounted.current) {
            return;
          }
          void handleUndo();
        },
      });
    }
  }

  async function handleBuildAgain() {
    // Try again on an older toast does nothing once a build has landed, so it never builds a second routine.
    if (isBuildRunning.current || currentView.current !== "undone") {
      return;
    }
    isBuildRunning.current = true;
    setIsRebuilding(true);
    let hasBuilt = false;
    try {
      hasBuilt = (await build()).kind === "built";
    } catch {
      // The hook answers with outcomes, so a throw is a build that did not land.
    }
    isBuildRunning.current = false;
    // Both change together, so the button is never ready again under the routine that was just built.
    if (hasBuilt) {
      currentView.current = "built";
      setView("built");
    } else {
      toast.show({
        message: TRAIN_GOAL_NO_ROUTINE.buildFailed,
        tone: "danger",
        actionLabel: RETRY_LABEL,
        onAction: () => {
          if (!isMounted.current) {
            return;
          }
          void handleBuildAgain();
        },
      });
    }
    setIsRebuilding(false);
  }

  const days = describeBuiltRoutineDays(routine);
  const cardTitle = {
    built: activeTitle,
    undone: ASSISTANT_CARD_WORDS.undoneTitle,
    unavailable: activeTitle,
    other_active: describeBuiltFromGoal(routine.name),
  }[view];

  return (
    // The insets are runtime values no class can name, so they go through variables, as the questions' do.
    <View
      className="flex-1 bg-background pt-[var(--inset-top)]"
      style={vars({ "--inset-top": insets.top })}
    >
      <SheetHeader title={BUILT_ROUTINE_SCREEN.title} />
      <ScrollView contentContainerClassName="gap-3 px-4 pb-4 pt-1">
        <View aria-label={cardTitle} role="region">
          {view === "built" || view === "unavailable" || view === "other_active" ? (
            <AssistantActionCard
              dayLayout="open"
              days={days}
              icon={view === "other_active" ? "Calendar" : "CircleCheck"}
              iconTone={view === "other_active" ? "secondary" : "success"}
              link={{
                label: GOAL_ROUTINE_ACTIONS.editRoutine,
                onPress: () => {
                  router.push(editRoutinePath(routine.id));
                },
              }}
              subtitle={
                view === "built"
                  ? earlierName === null
                    ? describeRoutineActiveSub(null)
                    : describeReplacedRoutine(earlierName)
                  : view === "unavailable"
                    ? BUILT_ROUTINE_SCREEN.undoUnavailable
                    : BUILT_ROUTINE_SCREEN.otherActive
              }
              subtitleTone={view === "built" ? "muted" : "secondary"}
              title={cardTitle}
              undo={
                view === "built"
                  ? {
                      state: isUndoing ? "busy" : "available",
                      label: ASSISTANT_CARD_WORDS.undoLabel,
                      onPress: () => {
                        void handleUndo();
                      },
                    }
                  : undefined
              }
            />
          ) : (
            <AssistantActionCard
              icon="RotateCcw"
              iconTone="muted"
              subtitle={
                isReplacing
                  ? earlierName === null
                    ? undefined
                    : describeRoutineActiveUndone(earlierName)
                  : describeBuiltRoutineRemoved(routine.name)
              }
              title={cardTitle}
              undo={{ state: "done", label: ASSISTANT_CARD_WORDS.undoLabel }}
            />
          )}
        </View>
        {view === "undone" && !isReplacing ? (
          <Text className="px-1" tone="secondary">
            {BUILT_ROUTINE_SCREEN.undoneBody}
          </Text>
        ) : null}
      </ScrollView>
      <GoalScreenFooter>
        {view === "undone" && !isReplacing ? (
          <>
            <Button
              key="build-again"
              fullWidth
              accessibilityLabel={GOAL_ROUTINE_ACTIONS.buildMyRoutine}
              haptic="confirm"
              loading={isRebuilding}
              size="lg"
              onPress={() => {
                void handleBuildAgain();
              }}
            >
              {GOAL_ROUTINE_ACTIONS.buildMyRoutine}
            </Button>
            <Button
              key="done-after-undo"
              disabled={isRebuilding}
              fullWidth
              size="lg"
              variant="secondary"
              onPress={leaveForTrain}
            >
              {GOAL_ROUTINE_ACTIONS.done}
            </Button>
          </>
        ) : (
          <Button key="done" fullWidth size="lg" onPress={leaveForTrain}>
            {GOAL_ROUTINE_ACTIONS.done}
          </Button>
        )}
      </GoalScreenFooter>
    </View>
  );
}
