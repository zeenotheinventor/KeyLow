import { useActiveRoutine } from "@keylow/api-client";
import {
  describeBuildOfferBody,
  describeRoutineKept,
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  GOAL_SAVED_SCREEN,
  GOAL_SUMMARY_BUILD,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_OFFLINE_TITLE,
} from "@keylow/core/copy";
import { useFocusEffect, useRouter } from "expo-router";
import { vars } from "nativewind";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useIsOnline } from "../../../lib/connectivity";
import { goalRoutinePath } from "../../../lib/goalRoutes";
import { TrainIconTile } from "../../TrainScreen/TrainIconTile";
import { Banner, Button, Card, SheetHeader, Text, useToast } from "../../ui";
import { GoalScreenFooter } from "../GoalScreenFooter";
import { useFinishGoalFlow } from "../useFinishGoalFlow";
import { useGoalRoutineBuild } from "../useGoalRoutineBuild";
import { useReturnToEquipmentQuestion } from "../useReturnToEquipmentQuestion";

type Stage = "idle" | "working" | "built";

/**
 * "Goal saved", where a person who keeps an active routine lands after saving a changed goal. The routine is
 * as it was, and the screen says so, naming it. It offers Build a routine from this goal beside Done: the build
 * makes a new routine active at once, keeps the earlier one under Routines and opens the built routine, where
 * Undo makes the earlier one active again. There is no back button and no swipe back, and the Android back
 * button does what Done does. While the build runs the button is busy, Done is dimmed and the back button is
 * taken and does nothing. A build that fails is the danger toast with Try again, the screen unchanged, and a
 * week that cannot be made is the review banner with Change my answers and Done. The routine's name is kept
 * from the press, so the line does not change under a build while the routines are read again. While it is
 * read, or when it cannot be, the banner and the card show their titles alone. Nothing a routine holds
 * reaches a log or a report from here.
 */
export function GoalSavedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const finishFlow = useFinishGoalFlow();
  const returnToEquipmentQuestion = useReturnToEquipmentQuestion();
  const isOnline = useIsOnline();
  const { build } = useGoalRoutineBuild();
  const activeRoutine = useActiveRoutine();
  const [stage, setStage] = useState<Stage>("idle");
  const [isRefused, setIsRefused] = useState(false);
  // Set by the first press, so a second press in the same moment does not build twice, and kept set once the
  // routine is built or the week was refused. A toast's Try again keeps the closure it was shown under, so it
  // reads this and builds nothing once the screen has moved on.
  const canBuild = useRef(true);
  // The toast outlives this screen by up to 5 seconds and keeps its closure, so its Try again asks this first.
  const isMounted = useRef(true);
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  // The name is kept when the build starts, so a refresh of the routines under the build never changes the line.
  const [keptName, setKeptName] = useState<string | null>(null);
  const routineName = keptName ?? activeRoutine.data?.name ?? null;

  const isLeaving = stage !== "idle";
  const isOffline = !isOnline && stage === "idle" && !isRefused;

  // The Android back button does what Done does, and does nothing while the build runs, so the screen cannot
  // be left half way. Only while this is the focused screen: the built routine over it takes the button itself.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!isLeaving) {
          finishFlow();
        }
        return true;
      });
      return () => {
        subscription.remove();
      };
    }, [finishFlow, isLeaving]),
  );

  async function handleBuild() {
    if (!canBuild.current) {
      return;
    }
    canBuild.current = false;
    setKeptName(routineName);
    setStage("working");
    let didFail = false;
    try {
      const outcome = await build();
      if (outcome.kind === "built") {
        // The button stays busy: the routine is saved and active, and its screen is opening over this one.
        setStage("built");
        router.push(goalRoutinePath());
        return;
      }
      if (outcome.kind === "cannot_build") {
        setIsRefused(true);
      } else {
        didFail = true;
      }
    } catch {
      // The error is not read: the hook answers with outcomes, and a throw can only be a failed build.
      didFail = true;
    }
    setStage("idle");
    if (didFail) {
      canBuild.current = true;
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
    }
  }

  return (
    // The insets are runtime values no class can name, so they go through variables, as the questions' do.
    <View
      className="flex-1 bg-background pt-[var(--inset-top)]"
      style={vars({ "--inset-top": insets.top })}
    >
      <SheetHeader title={GOAL_SAVED_SCREEN.title} />
      <ScrollView contentContainerClassName="gap-4 px-4 pb-4 pt-1">
        {isOffline ? (
          <Banner
            body={TRAIN_GOAL_NO_ROUTINE.offlineLine}
            title={TRAIN_OFFLINE_TITLE}
            variant="offline"
          />
        ) : null}
        {isRefused ? (
          <Banner
            announce
            body={GOAL_ROUTINE_CANNOT_BUILD_BODY}
            title={GOAL_SUMMARY_BUILD.cannotBuildTitle}
            variant="review"
          />
        ) : null}
        <Banner
          body={routineName === null ? undefined : describeRoutineKept(routineName)}
          title={GOAL_SAVED_SCREEN.bannerTitle}
          variant="success"
        />
        {isRefused ? null : (
          <Card aria-label={GOAL_SAVED_SCREEN.offerTitle} role="region">
            <View className="gap-2">
              <View className="flex-row items-center gap-3">
                <TrainIconTile name="Calendar" />
                <Text className="min-w-0 flex-1" role="heading" variant="h2">
                  {GOAL_SAVED_SCREEN.offerTitle}
                </Text>
              </View>
              {routineName === null ? null : (
                <Text tone="secondary">{describeBuildOfferBody(routineName)}</Text>
              )}
            </View>
          </Card>
        )}
      </ScrollView>
      <GoalScreenFooter>
        {isRefused ? (
          <>
            <Button key="change-answers" fullWidth size="lg" onPress={returnToEquipmentQuestion}>
              {GOAL_ROUTINE_ACTIONS.changeMyAnswers}
            </Button>
            <Button
              key="done-after-refusal"
              fullWidth
              size="lg"
              variant="secondary"
              onPress={finishFlow}
            >
              {GOAL_ROUTINE_ACTIONS.done}
            </Button>
          </>
        ) : (
          <>
            <Button key="done" disabled={isLeaving} fullWidth size="lg" onPress={finishFlow}>
              {GOAL_ROUTINE_ACTIONS.done}
            </Button>
            {isLeaving ? (
              <Button
                key="building"
                fullWidth
                loading
                accessibilityLabel={TRAIN_GOAL_NO_ROUTINE.buildingName}
                size="lg"
                variant="secondary"
              >
                {GOAL_ROUTINE_ACTIONS.buildFromGoal}
              </Button>
            ) : (
              <Button
                key="build-from-goal"
                disabled={isOffline}
                fullWidth
                haptic="confirm"
                size="lg"
                variant="secondary"
                onPress={() => {
                  void handleBuild();
                }}
              >
                {GOAL_ROUTINE_ACTIONS.buildFromGoal}
              </Button>
            )}
          </>
        )}
      </GoalScreenFooter>
    </View>
  );
}
