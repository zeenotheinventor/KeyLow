import { useNavigation, useRouter } from "expo-router";
import { useCallback } from "react";

import { trainPath } from "../../lib/routineRoutes";

/**
 * Returns what ends the goal flow on the Train tab, whatever opened it. The flow is one screen of the root
 * stack, so dismissing to the Train tab pops it and shows the tab from the screens under it, and nothing of
 * the flow is left to come back to. When nothing is under the flow, as after a cold link, the tab replaces it.
 * This is for the screens that end with a routine, or without one, where Train shows what the person has.
 * The questions close to where the flow was opened instead, with `useCloseGoalFlow`.
 */
export function useLeaveGoalFlowForTrain(): () => void {
  const navigation = useNavigation();
  const router = useRouter();

  return useCallback(() => {
    if (navigation.getParent()?.canGoBack() === true) {
      router.dismissTo(trainPath());
    } else {
      router.replace(trainPath());
    }
  }, [navigation, router]);
}
