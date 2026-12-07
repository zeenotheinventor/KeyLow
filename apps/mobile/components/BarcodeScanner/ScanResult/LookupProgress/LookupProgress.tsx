import { View } from "react-native";
import Animated from "react-native-reanimated";

import { useSpinStyle } from "../../../../lib/motion";
import { Icon, Text } from "../../../ui";

import type { LookupProgressProps } from "./types";

/**
 * A spinner and a line that says what the app is doing, announced politely as it appears. With a `detail`
 * the message is drawn as the photo board has it, in the strong style, with the detail under it, centred, and the two are said together as one status.
 */
export function LookupProgress({ message, detail }: LookupProgressProps) {
  const animatedStyle = useSpinStyle();
  // A class and an animated style cannot share an element, so the turn sits on a wrapper with no class. The wrapper has no role, so its id is for the test that reads the turn.
  const spinner = (
    <Animated.View style={animatedStyle} testID="lookup-progress-spinner">
      <Icon name="LoaderCircle" tone="accent-ink" />
    </Animated.View>
  );

  if (detail === undefined) {
    return (
      <View
        accessible
        aria-live="polite"
        className="flex-row items-center gap-2 px-1"
        role="status"
      >
        {spinner}
        <Text tone="secondary">{message}</Text>
      </View>
    );
  }

  return (
    <View accessible aria-live="polite" className="items-center gap-1" role="status">
      <View className="flex-row items-center gap-2">
        {spinner}
        <Text variant="body-strong">{message}</Text>
      </View>
      <Text className="text-center" tone="secondary">
        {detail}
      </Text>
    </View>
  );
}
