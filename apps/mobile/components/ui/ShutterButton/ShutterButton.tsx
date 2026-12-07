import { View } from "react-native";

import { PressableSurface } from "../PressableSurface";

import type { ShutterButtonProps } from "./types";

/**
 * The camera's shutter, as the `photo.capture` board draws it: a 72 point round button, an accent ring
 * around an accent disc, with no visible words. It takes one photo per press and knows nothing of the
 * camera. It presses as the kit's other surfaces do.
 */
export function ShutterButton({
  label,
  disabled = false,
  onPress,
  className = "",
}: ShutterButtonProps) {
  return (
    <View className={className}>
      <PressableSurface
        className={`h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-pill border-[3px] border-accent ${disabled ? "opacity-40" : ""}`}
        disabled={disabled}
        label={label}
        onPress={onPress}
      >
        <View aria-hidden className="h-[56px] w-[56px] rounded-pill bg-accent" />
      </PressableSurface>
    </View>
  );
}
