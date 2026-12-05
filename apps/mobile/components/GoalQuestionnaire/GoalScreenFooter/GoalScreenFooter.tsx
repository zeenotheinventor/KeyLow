import { vars } from "nativewind";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { GoalScreenFooterProps } from "./types";

// The footer sits on the bottom inset, and never closer than 12 points to the screen's edge.
const MINIMUM_FOOTER_BOTTOM_PADDING = 12;

/** The fixed footer of the goal flow's last screens: a hairline over the surface, on the bottom inset. The content above it scrolls. */
export function GoalScreenFooter({ children }: GoalScreenFooterProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      className="gap-2 border-t border-border bg-surface px-4 pt-3 pb-[var(--footer-bottom-padding)]"
      style={vars({
        "--footer-bottom-padding": Math.max(insets.bottom, MINIMUM_FOOTER_BOTTOM_PADDING),
      })}
    >
      {children}
    </View>
  );
}
