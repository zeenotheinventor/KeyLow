import { GOAL_ROUTINE_ACTIONS, TRAIN_GOAL_NO_ROUTINE, TRAIN_NO_ROUTINE } from "@keylow/core/copy";
import { View } from "react-native";

import { Button, Card, Text } from "../../ui";
import { TrainIconTile } from "../TrainIconTile";

import type { TrainNoRoutineProps } from "./types";

/**
 * The card for a person who has trained but has no active routine, as the no routine board draws it: a
 * calendar tile beside the title, a sentence, and the two ways forward side by side. A button is drawn only
 * when its handler is given, so none is a dead control. With a stored goal (`onBuild`) Build my routine joins
 * as the main button and the three sit one to a line, as `train.no-routine · goal-set` draws them.
 */
export function TrainNoRoutine({
  onCreateRoutine,
  onLogSession,
  isLogDisabled,
  isStarting = false,
  onBuild,
  buildState = "ready",
}: TrainNoRoutineProps) {
  const hasActions =
    onBuild !== undefined || onCreateRoutine !== undefined || onLogSession !== undefined;
  const isBuilding = buildState === "building";

  return (
    <Card>
      <View className="gap-2">
        <View className="flex-row items-center gap-3">
          <TrainIconTile name="Calendar" />
          <Text className="min-w-0 flex-1" role="heading" variant="h2">
            {TRAIN_NO_ROUTINE.title}
          </Text>
        </View>
        <Text tone="secondary">{TRAIN_NO_ROUTINE.body}</Text>
        {onBuild !== undefined ? (
          <View className="mt-2 gap-2">
            <Button
              accessibilityLabel={
                isBuilding
                  ? TRAIN_GOAL_NO_ROUTINE.buildingName
                  : GOAL_ROUTINE_ACTIONS.buildMyRoutine
              }
              disabled={buildState === "offline"}
              fullWidth
              loading={isBuilding}
              onPress={onBuild}
            >
              {GOAL_ROUTINE_ACTIONS.buildMyRoutine}
            </Button>
            {buildState === "offline" ? (
              <Text className="text-center" tone="secondary" variant="caption">
                {TRAIN_GOAL_NO_ROUTINE.offlineLine}
              </Text>
            ) : null}
            {onCreateRoutine === undefined ? null : (
              <Button disabled={isBuilding} fullWidth variant="secondary" onPress={onCreateRoutine}>
                {TRAIN_NO_ROUTINE.createAction}
              </Button>
            )}
            {onLogSession === undefined ? null : (
              <Button
                disabled={isLogDisabled || isBuilding}
                fullWidth
                loading={isStarting}
                variant="secondary"
                onPress={onLogSession}
              >
                {TRAIN_NO_ROUTINE.logAction}
              </Button>
            )}
          </View>
        ) : hasActions ? (
          <View className="mt-2 flex-row gap-2">
            {onCreateRoutine === undefined ? null : (
              <Button className="flex-1" onPress={onCreateRoutine}>
                {TRAIN_NO_ROUTINE.createAction}
              </Button>
            )}
            {onLogSession === undefined ? null : (
              <Button
                className="flex-1"
                disabled={isLogDisabled}
                loading={isStarting}
                variant="secondary"
                onPress={onLogSession}
              >
                {TRAIN_NO_ROUTINE.logAction}
              </Button>
            )}
          </View>
        ) : null}
      </View>
    </Card>
  );
}
