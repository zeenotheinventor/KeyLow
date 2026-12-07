import { useNavigation, useRouter } from "expo-router";
import { useCallback } from "react";

import { goalQuestionPathOf, readGoalStep } from "../../lib/goalRoutes";

import type { GoalQuestionStep } from "@keylow/core/copy";

// The question a route of the flow's stack shows, or `undefined` for a route that is not a question.
function questionOfRoute(route: { params?: object | undefined }): GoalQuestionStep | undefined {
  const { params } = route;
  if (params === undefined || !("step" in params) || typeof params.step !== "string") {
    return undefined;
  }
  return readGoalStep(params.step);
}

/**
 * Returns what takes Your priorities back to What can you use? with every answer filled. When the question
 * is in the flow's stack, the screens above it are popped, so the flow is the stack it was and there is one
 * Your priorities once the questions are answered again. Pop-to by address is not used for this, since the
 * questions are one route and it would stop at the nearest of them. When it is not in the stack, as when the
 * flow opened on Your priorities, the question takes the place of Your priorities.
 */
export function useReturnToEquipmentQuestion(): () => void {
  const navigation = useNavigation();
  const router = useRouter();

  return useCallback(() => {
    const routes = navigation.getState()?.routes ?? [];
    const equipmentPosition = routes.map(questionOfRoute).lastIndexOf("equipment");

    if (equipmentPosition === -1) {
      router.replace(goalQuestionPathOf("equipment"));
    } else {
      router.dismiss(routes.length - 1 - equipmentPosition);
    }
  }, [navigation, router]);
}
