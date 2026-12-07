import {
  GOAL_ROUTINE_ACTIONS,
  GOAL_SUMMARY,
  GOAL_SUMMARY_BUILD,
  RETRY_LABEL,
  TRAIN_GOAL_NO_ROUTINE,
} from "@keylow/core/copy";

import { Button, Text } from "../../../ui";
import { GoalScreenFooter } from "../../GoalScreenFooter";

import type { GoalSummaryFooterProps } from "./types";

/**
 * The footer of Your priorities. Each button has a key of its own, because a button that is replaced by
 * another at the same place would otherwise keep its native view, and Android keeps "busy" in its content
 * description, so TalkBack would still say "busy" for a button that is ready. What is running or has failed
 * decides it before the answers do: the stored goal is restarted from the answers once they are saved, which
 * would otherwise swap the buttons in the middle of the build.
 */
export function GoalSummaryFooter({
  offer,
  stage,
  failure,
  isOffline,
  isSavingGoal,
  onSaveAndBuild,
  onBuild,
  onDone,
  onSave,
  onTryAgain,
  onNotNow,
  onChangeAnswers,
  onCreateOwnRoutine,
}: GoalSummaryFooterProps) {
  if (stage === "saved") {
    // The goal is saved and Goal saved is opening over this screen, so Save goal stays busy until it is in front.
    return (
      <GoalScreenFooter>
        <Button key="save" fullWidth loading size="lg">
          {GOAL_SUMMARY.saveAction}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (stage !== "idle" && offer === "keep_or_build") {
    return (
      <GoalScreenFooter>
        <Button key="done" disabled fullWidth size="lg">
          {GOAL_ROUTINE_ACTIONS.done}
        </Button>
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
      </GoalScreenFooter>
    );
  }

  if (stage !== "idle") {
    return (
      <GoalScreenFooter>
        {failure === null ? <Caption /> : null}
        <Button
          key="busy"
          fullWidth
          loading
          accessibilityLabel={GOAL_SUMMARY_BUILD.savingName}
          size="lg"
        >
          {GOAL_SUMMARY_BUILD.saveAndBuildAction}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (failure === "failed") {
    return (
      <GoalScreenFooter>
        <Button key="try-again" fullWidth haptic="confirm" size="lg" onPress={onTryAgain}>
          {RETRY_LABEL}
        </Button>
        <Button key="not-now" fullWidth size="lg" variant="secondary" onPress={onNotNow}>
          {GOAL_ROUTINE_ACTIONS.notNow}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (failure === "cannot_build") {
    return (
      <GoalScreenFooter>
        <Button key="change-answers" fullWidth size="lg" onPress={onChangeAnswers}>
          {GOAL_ROUTINE_ACTIONS.changeMyAnswers}
        </Button>
        {offer === "keep_or_build" ? (
          <Button key="done-after-refusal" fullWidth size="lg" variant="secondary" onPress={onDone}>
            {GOAL_ROUTINE_ACTIONS.done}
          </Button>
        ) : (
          <Button
            key="create-own-routine"
            fullWidth
            size="lg"
            variant="secondary"
            onPress={onCreateOwnRoutine}
          >
            {GOAL_ROUTINE_ACTIONS.createMyOwnRoutine}
          </Button>
        )}
      </GoalScreenFooter>
    );
  }

  if (offer === "save_and_build") {
    return (
      <GoalScreenFooter>
        <Caption />
        <Button
          key="save-and-build"
          fullWidth
          disabled={isOffline}
          haptic="confirm"
          size="lg"
          onPress={onSaveAndBuild}
        >
          {GOAL_SUMMARY_BUILD.saveAndBuildAction}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (offer === "build") {
    return (
      <GoalScreenFooter>
        <Caption />
        <Button
          key="build"
          fullWidth
          disabled={isOffline}
          haptic="confirm"
          size="lg"
          onPress={onBuild}
        >
          {GOAL_ROUTINE_ACTIONS.buildMyRoutine}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (offer === "keep_or_build") {
    return (
      <GoalScreenFooter>
        <Button key="done" fullWidth size="lg" onPress={onDone}>
          {GOAL_ROUTINE_ACTIONS.done}
        </Button>
        <Button
          key="build-from-goal"
          fullWidth
          disabled={isOffline}
          haptic="confirm"
          size="lg"
          variant="secondary"
          onPress={onBuild}
        >
          {GOAL_ROUTINE_ACTIONS.buildFromGoal}
        </Button>
      </GoalScreenFooter>
    );
  }

  if (offer === "save") {
    return (
      <GoalScreenFooter>
        <Button
          key="save"
          fullWidth
          haptic="confirm"
          loading={isSavingGoal}
          size="lg"
          onPress={onSave}
        >
          {GOAL_SUMMARY.saveAction}
        </Button>
      </GoalScreenFooter>
    );
  }

  return null;
}

function Caption() {
  return (
    // The line sits 4 points above the button, on top of the footer's 8.
    <Text className="pb-1" tone="secondary" variant="caption">
      {GOAL_SUMMARY_BUILD.caption}
    </Text>
  );
}
