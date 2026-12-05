import { useActiveRoutine, useSaveTrainingGoals } from "@keylow/api-client";
import {
  describePriorities,
  GOAL_ERRORS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SUMMARY,
  GOAL_SUMMARY_BUILD,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_OFFLINE_TITLE,
  RETRY_LABEL,
} from "@keylow/core/copy";
import {
  deriveMusclePriority,
  GOAL_PRESETS_V1,
  priorityFigureValues,
  summarisePriorities,
} from "@keylow/core/training";
import { useFocusEffect, useRouter } from "expo-router";
import { vars } from "nativewind";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GoalSummaryFooter } from "./GoalSummaryFooter";
import { useBodyFigure } from "../../../lib/bodyFigure";
import { useIsOnline } from "../../../lib/connectivity";
import { goalRoutinePath, goalSavedPath } from "../../../lib/goalRoutes";
import { newRoutinePath } from "../../../lib/routineRoutes";
import { Banner, BodyFigure, Card, SheetHeader, Text, useToast } from "../../ui";
import { PriorityRow } from "../PriorityRow";
import { useFinishGoalFlow } from "../useFinishGoalFlow";
import { useGoalDraft } from "../useGoalDraft";
import { useGoalRoutineBuild } from "../useGoalRoutineBuild";
import { useLeaveGoalFlowForTrain } from "../useLeaveGoalFlowForTrain";
import { useReturnToEquipmentQuestion } from "../useReturnToEquipmentQuestion";

import type { GoalSummaryFooterOffer, GoalSummaryFooterStage } from "./GoalSummaryFooter";
import type { GoalSummaryScreenProps } from "./types";

const FIGURE_WIDTH = 70;

// The space a figure takes at that width, 154 points tall from the 200 by 440 drawing, which is held while
// the figures are not drawn so the legend beside them does not move. The classes are written out so
// Tailwind sees them.
const FIGURE_SPACE_CLASS_NAME = "h-[154px] w-[70px] shrink-0";

/**
 * "Your priorities", the last screen of the goal questionnaire: the answers restated, a row for each group of
 * muscles, the front and back of the body filled on the volume scale, and a footer. The rows count the
 * muscles of the active routine as kept up, as the plan does. While the routine is being read the rows and the
 * figures are not drawn, so no muscle shows as left out and then flips to kept up when the routine arrives. A
 * routine that cannot be read counts as none for the rows. The answers line and the legend do not wait for it.
 * The figures are always the flat drawings, in the male or female figure the setting has.
 *
 * The footer depends on the routine. With none, changed answers (a first goal, or a changed one) say Save goal
 * and build my routine, and the stored goal says Build my routine: the build saves the goal first when it is
 * changed, makes the week from it the active routine, and opens the built routine. A read of the routine that
 * is pending or failed never builds, since it cannot say there is none. With an active routine, changed
 * answers say Save goal, which sends the answers once, leaves the routine alone and opens Goal saved over this
 * screen, and the stored goal says Done, which ends the flow (back on the Goal screen when the flow was opened
 * from it and where closing leaves otherwise), and Build a routine from this goal, which builds at once over
 * the active routine and opens the built routine. A build that did not land keeps the screen: with no routine
 * an error banner with Try again and Not now when it failed, and a review banner with Change my answers and
 * Create my own routine when the week cannot be made. Over a routine a failed build is the danger toast with
 * Try again, the screen unchanged, and a refused week is the review banner with Change my answers and Done.
 * Try again builds and never saves the goal a second time, and does nothing once the screen has moved on.
 * Nothing can leave the screen while it builds, and a build that landed stays busy until its screen is open.
 * A save that fails keeps the answers and shows the error toast, so it can be tried again. Nothing the
 * answers say reaches a log or a report from here.
 */
export function GoalSummaryScreen({ answers }: GoalSummaryScreenProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const finishFlow = useFinishGoalFlow();
  const leaveForTrain = useLeaveGoalFlowForTrain();
  const returnToEquipmentQuestion = useReturnToEquipmentQuestion();
  const isOnline = useIsOnline();
  const { hasChanges, restart } = useGoalDraft();
  const { build } = useGoalRoutineBuild();
  const { figure, isReady: isFigureReady } = useBodyFigure();
  const routine = useActiveRoutine();
  const saveGoal = useSaveTrainingGoals();
  // Set by the first press, so a second press in the same moment does not save, build or leave twice.
  const isWorking = useRef(false);
  // Set once the week was refused, so a toast's Try again made before it cannot build over the refusal.
  const isRefused = useRef(false);
  const [stage, setStage] = useState<GoalSummaryFooterStage>("idle");
  // What the footer offered and what the rows counted when the press left idle. The routines are read again
  // after a build and answer the new routine, which would swap the footer and redraw the rows under the busy
  // button, so both are drawn from this until the screen is idle again.
  const [frozen, setFrozen] = useState<{
    offer: GoalSummaryFooterOffer;
    routineRead: typeof routine.data;
  } | null>(null);
  // The toast outlives this screen by up to 5 seconds and keeps its closure, so its Try again asks this first.
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  const [failure, setFailure] = useState<"failed" | "cannot_build" | null>(null);

  // A read that failed has no data either, and counts as no routine so the screen does not wait for ever.
  const isRoutineKnown = routine.data !== undefined || routine.isError;
  const liveRoutineRead = routine.data ?? null;
  const routineRead =
    stage === "idle" || frozen === null ? liveRoutineRead : (frozen.routineRead ?? null);
  const { copy, values } = useMemo(() => {
    const summary = summarisePriorities(
      answers,
      deriveMusclePriority(answers, GOAL_PRESETS_V1),
      routineRead,
    );
    return { copy: describePriorities(summary), values: priorityFigureValues(summary) };
  }, [answers, routineRead]);

  // Only a read that finished decides. One that found none may build, and one that found a routine offers
  // Build a routine from this goal for the stored goal. A pending or a failed read cannot say either, so it
  // counts as a routine that is left alone, with nothing to offer for the stored goal.
  const hasNoRoutine = routine.data === null;
  const hasActiveRoutine = routine.data !== undefined && routine.data !== null;
  const liveOffer = chooseOffer({ hasNoRoutine, hasActiveRoutine, hasChanges });
  const offer = stage === "idle" || frozen === null ? liveOffer : frozen.offer;
  const isLeaving = stage !== "idle";
  const isOffering = offer === "save_and_build" || offer === "build" || offer === "keep_or_build";
  const isOffline = !isOnline && stage === "idle" && failure === null && isOffering;

  // While the goal saves and the routine builds the screen cannot be left half way. The iOS swipe is off for
  // the flow, and the header's back is dimmed, so the Android back button is the last way out. Only while this
  // is the focused screen: the built routine and the editor over it take the button for themselves.
  useFocusEffect(
    useCallback(() => {
      if (!isLeaving) {
        return undefined;
      }
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => true);
      return () => {
        subscription.remove();
      };
    }, [isLeaving]),
  );

  // Goal saved was pushed over this screen while the stage was `saved`, and the stage must not outlive it. When
  // this screen is in front again (Change my answers replaced Goal saved, or the person went back), the goal is
  // stored and the draft was restarted, so it reads as the stored goal and is ready again.
  const stageRef = useRef(stage);
  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  const hasLeftWhileSaved = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (stageRef.current === "saved" && hasLeftWhileSaved.current) {
        hasLeftWhileSaved.current = false;
        isWorking.current = false;
        setStage("idle");
      }
      return () => {
        if (stageRef.current === "saved") {
          hasLeftWhileSaved.current = true;
        }
      };
    }, []),
  );

  function goBack() {
    router.back();
  }

  async function buildRoutine(isOverRoutine: boolean) {
    setFrozen({ offer: liveOffer, routineRead: routine.data });
    setStage("working");
    let didFail = false;
    try {
      const outcome = await build();
      if (outcome.kind === "built") {
        // The button stays busy: the routine is saved and active, and its screen is opening over this one.
        setFailure(null);
        setStage("built");
        router.push(goalRoutinePath());
        return;
      }
      if (outcome.kind === "cannot_build") {
        isRefused.current = true;
        setFailure("cannot_build");
      } else {
        didFail = true;
      }
    } catch {
      // The error is not read: the hook answers with outcomes, and a throw can only be a failed build.
      didFail = true;
    }
    isWorking.current = false;
    setStage("idle");
    if (!didFail) {
      return;
    }
    if (isOverRoutine) {
      // The routine is untouched, so the screen stays as it was and the toast says nothing changed.
      toast.show({
        message: TRAIN_GOAL_NO_ROUTINE.buildFailed,
        tone: "danger",
        actionLabel: RETRY_LABEL,
        onAction: () => {
          if (!isMounted.current) {
            return;
          }
          void handleBuild();
        },
      });
    } else {
      setFailure("failed");
    }
  }

  async function handleSaveAndBuild() {
    if (isWorking.current) {
      return;
    }
    isWorking.current = true;
    setFrozen({ offer: liveOffer, routineRead: routine.data });
    setStage("working");
    try {
      await saveGoal.mutateAsync(answers);
    } catch {
      // The error is not read: it can carry the answers, and the toast states the rule instead.
      isWorking.current = false;
      setStage("idle");
      toast.show({ message: GOAL_ERRORS.save, tone: "danger" });
      return;
    }
    // The goal is stored now, so a return to this screen reads as the stored goal.
    restart(answers);
    await buildRoutine(false);
  }

  async function handleBuild() {
    // A toast's Try again keeps the closure it was shown under, so it reads the refs, and builds nothing once
    // the screen has moved on or the week was refused.
    if (isWorking.current || isRefused.current) {
      return;
    }
    isWorking.current = true;
    await buildRoutine(offer === "keep_or_build");
  }

  async function handleSave() {
    if (isWorking.current) {
      return;
    }
    isWorking.current = true;
    try {
      await saveGoal.mutateAsync(answers);
    } catch {
      isWorking.current = false;
      toast.show({ message: GOAL_ERRORS.save, tone: "danger" });
      return;
    }
    // The goal is stored now, so a return to this screen reads as the stored goal. The button stays busy until
    // Goal saved is in front, and the press guard stays set, so nothing saves a second time.
    restart(answers);
    setFrozen({ offer: liveOffer, routineRead: routine.data });
    setStage("saved");
    router.push(goalSavedPath());
  }

  return (
    // The insets are runtime values no class can name, so they go through variables, as the questions' do.
    <View
      className="flex-1 bg-background pt-[var(--inset-top)]"
      style={vars({ "--inset-top": insets.top })}
    >
      <SheetHeader
        leading={{
          icon: "ChevronLeft",
          label: GOAL_SUMMARY.backLabel,
          disabled: isLeaving,
          onPress: goBack,
        }}
        title={GOAL_SUMMARY.title}
      />
      <ScrollView contentContainerClassName="gap-3 px-4 pb-4 pt-1">
        {isOffline ? (
          <Banner
            body={
              offer === "keep_or_build"
                ? TRAIN_GOAL_NO_ROUTINE.offlineLine
                : GOAL_SUMMARY_BUILD.offlineBody
            }
            title={TRAIN_OFFLINE_TITLE}
            variant="offline"
          />
        ) : null}
        {failure === "failed" ? (
          <Banner
            body={GOAL_SUMMARY_BUILD.buildFailedBody}
            title={GOAL_SUMMARY_BUILD.buildFailedTitle}
            variant="error"
          />
        ) : null}
        {failure === "cannot_build" ? (
          <Banner
            announce
            body={GOAL_ROUTINE_CANNOT_BUILD_BODY}
            title={GOAL_SUMMARY_BUILD.cannotBuildTitle}
            variant="review"
          />
        ) : null}
        <Text tone="secondary">{copy.answers}</Text>
        <Card aria-label={GOAL_SUMMARY.prioritiesSectionName} role="region">
          <View className="gap-3">
            {isRoutineKnown
              ? copy.rows.map((row) => <PriorityRow key={row.group} {...row} />)
              : null}
          </View>
        </Card>
        <View className="flex-row gap-2">
          {isFigureReady && isRoutineKnown
            ? (["front", "back"] as const).map((side) => (
                <BodyFigure
                  key={side}
                  body={figure}
                  label={
                    side === "front" ? GOAL_SUMMARY.bodyMapFrontName : GOAL_SUMMARY.bodyMapBackName
                  }
                  scale="volume"
                  side={side}
                  values={values}
                  w={FIGURE_WIDTH}
                />
              ))
            : [0, 1].map((place) => <View key={place} className={FIGURE_SPACE_CLASS_NAME} />)}
          <Text className="flex-1 self-center" tone="muted" variant="caption">
            {copy.legend}
          </Text>
        </View>
      </ScrollView>
      <GoalSummaryFooter
        failure={failure}
        isOffline={isOffline}
        isSavingGoal={saveGoal.isPending}
        offer={offer}
        stage={stage}
        onBuild={() => {
          void handleBuild();
        }}
        onChangeAnswers={returnToEquipmentQuestion}
        onCreateOwnRoutine={() => {
          router.push(newRoutinePath());
        }}
        onDone={finishFlow}
        onNotNow={leaveForTrain}
        onSave={() => {
          void handleSave();
        }}
        onSaveAndBuild={() => {
          void handleSaveAndBuild();
        }}
        onTryAgain={() => {
          void handleBuild();
        }}
      />
    </View>
  );
}

type OfferInputs = {
  hasNoRoutine: boolean;
  hasActiveRoutine: boolean;
  hasChanges: boolean;
};

function chooseOffer({
  hasNoRoutine,
  hasActiveRoutine,
  hasChanges,
}: OfferInputs): GoalSummaryFooterOffer {
  if (hasNoRoutine) {
    return hasChanges ? "save_and_build" : "build";
  }
  if (hasChanges) {
    return "save";
  }
  return hasActiveRoutine ? "keep_or_build" : "none";
}
