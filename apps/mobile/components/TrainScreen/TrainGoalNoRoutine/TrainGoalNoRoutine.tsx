import {
  GOAL_ROUTINE_ACTIONS,
  GOAL_ROUTINE_CANNOT_BUILD_BODY,
  TRAIN_FIRST_TIME,
  TRAIN_GOAL_NO_ROUTINE,
  describeTrainGoalBody,
} from "@keylow/core/copy";
import { View } from "react-native";

import { Button, Card, Text } from "../../ui";
import { TrainIconTile } from "../TrainIconTile";

import type { TrainGoalNoRoutineProps } from "./types";

/**
 * The card for a person whose goal is stored and who has no routine and has logged nothing, as the
 * `train.goal-no-routine` boards draw it: a target tile beside the title, the days and minutes of the goal,
 * and the three ways forward, one to a line, with Build my routine the main one. While it builds the button
 * is busy and the other two are dimmed. Offline the build is dimmed with a line that says why. When the
 * answers cannot make a week the card says so in place of its title, with a warning tile, and offers Change
 * my answers first, with no Try again. A button is drawn only when its handler is given, so none is a dead control.
 */
export function TrainGoalNoRoutine({
  state,
  days,
  minutes,
  onBuild,
  onChangeAnswers,
  onCreateRoutine,
  onLogSession,
  isLogDisabled,
  isStarting = false,
}: TrainGoalNoRoutineProps) {
  const isCannotBuild = state === "cannot_build";
  const isBuilding = state === "building";
  const title = isCannotBuild
    ? TRAIN_GOAL_NO_ROUTINE.cannotBuildTitle
    : TRAIN_GOAL_NO_ROUTINE.title;
  // Every button below has its own key. Without one, React reuses the button in the same
  // position when the card changes state, and Android keeps the busy state a Build my routine
  // button was given in the native view, so a screen reader reads "busy" in place of the label.
  const logButton =
    onLogSession === undefined ? null : (
      <Button
        key={isCannotBuild ? "cannot-build-log" : "log"}
        disabled={isLogDisabled || isBuilding}
        fullWidth
        loading={isStarting}
        quiet={isCannotBuild}
        variant={isCannotBuild ? "ghost" : "secondary"}
        onPress={onLogSession}
      >
        {TRAIN_FIRST_TIME.logAction}
      </Button>
    );

  return (
    <Card aria-label={title} role="region">
      <View className="gap-2">
        <View className="flex-row items-center gap-3">
          <TrainIconTile
            name={isCannotBuild ? "CircleAlert" : "Target"}
            tone={isCannotBuild ? "warning" : "secondary"}
          />
          <Text className="min-w-0 flex-1" role="heading" variant="h2">
            {title}
          </Text>
        </View>
        {isCannotBuild ? (
          <Text role="alert" tone="secondary">
            {GOAL_ROUTINE_CANNOT_BUILD_BODY}
          </Text>
        ) : (
          <Text tone="secondary">{describeTrainGoalBody(days, minutes)}</Text>
        )}
        <View className="mt-2 gap-2">
          {isCannotBuild ? (
            <>
              {onChangeAnswers === undefined ? null : (
                <Button key="change-answers" fullWidth onPress={onChangeAnswers}>
                  {GOAL_ROUTINE_ACTIONS.changeMyAnswers}
                </Button>
              )}
              {onCreateRoutine === undefined ? null : (
                <Button
                  key="cannot-build-create"
                  fullWidth
                  variant="secondary"
                  onPress={onCreateRoutine}
                >
                  {GOAL_ROUTINE_ACTIONS.createMyOwnRoutine}
                </Button>
              )}
              {logButton}
            </>
          ) : (
            <>
              {onBuild === undefined ? null : (
                <Button
                  key="build"
                  accessibilityLabel={
                    isBuilding
                      ? TRAIN_GOAL_NO_ROUTINE.buildingName
                      : GOAL_ROUTINE_ACTIONS.buildMyRoutine
                  }
                  disabled={state === "offline"}
                  fullWidth
                  loading={isBuilding}
                  onPress={onBuild}
                >
                  {GOAL_ROUTINE_ACTIONS.buildMyRoutine}
                </Button>
              )}
              {onBuild !== undefined && state === "offline" ? (
                <Text className="text-center" tone="secondary" variant="caption">
                  {TRAIN_GOAL_NO_ROUTINE.offlineLine}
                </Text>
              ) : null}
              {logButton}
              {onCreateRoutine === undefined ? null : (
                <Button
                  key="create"
                  disabled={isBuilding}
                  fullWidth
                  quiet
                  variant="ghost"
                  onPress={onCreateRoutine}
                >
                  {GOAL_ROUTINE_ACTIONS.createMyOwnRoutine}
                </Button>
              )}
            </>
          )}
        </View>
      </View>
    </Card>
  );
}
