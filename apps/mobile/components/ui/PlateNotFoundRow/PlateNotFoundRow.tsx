import { vars } from "nativewind";
import { useWindowDimensions, View } from "react-native";

import { Button } from "../Button";
import { useGroupedRowPosition } from "../GroupedList";
import { Icon } from "../Icon";
import { IconButton } from "../IconButton";
import { Text } from "../Text";

import type { PlateNotFoundRowProps } from "./types";

// The room the words ask for at normal text, in points. It grows with the font scale, so at large text
// the words ask for more than is left beside the buttons and the row wraps instead of cutting the name.
// Measured on a 411 dp Android at 2.0: the buttons take about 225 of the 361 inside the row, so 80 times 2
// is 160 and wraps, where the old fixed 120 fitted and cut the name. The words must not shrink: on
// Android a shrinking item is squeezed in place and the row never wraps.
const wordsBasis = 80;

/**
 * A row of "Your plate" for a food the photo named and the catalogue does not have, as the
 * `plate · from-photo-not-found` board draws it: the words, the line with the SearchX icon, a Search for it
 * button and an X. It is a list item for `GroupedList`, which draws the card and puts the divider above it.
 * In light the line is ink, as the kit draws warning words, and the icon keeps the warning colour.
 */
export function PlateNotFoundRow({
  words,
  line,
  searchLabel,
  searchName,
  dismissName,
  onSearch,
  onDismiss,
  disabled = false,
}: PlateNotFoundRowProps) {
  const { isFirst } = useGroupedRowPosition();
  const { fontScale } = useWindowDimensions();

  return (
    <View className={isFirst ? "" : "border-t border-border"}>
      {/* The row wraps: at the largest text sizes the buttons drop under the words, to the right, rather than squeezing the words away. */}
      <View className="flex-row flex-wrap items-center justify-end gap-2 py-2 pl-3 pr-1">
        {/* The buttons dim themselves when disabled, so only the words are dimmed here. */}
        <View
          className={`min-h-[48px] min-w-0 max-w-full shrink-0 grow basis-[var(--words-basis)] justify-center gap-[2px] ${disabled ? "opacity-40" : ""}`}
          // The basis follows the person's text size, a runtime value no class can name, so it goes through a variable.
          style={vars({ "--words-basis": wordsBasis * fontScale })}
        >
          <Text numberOfLines={1}>{words}</Text>
          <View className="flex-row items-start gap-1">
            <View className="pt-[1px]">
              <Icon name="SearchX" size={14} strokeWidth={2} tone="warning" />
            </View>
            <Text className="min-w-0 flex-1" tone="warning-ink" variant="caption">
              {line}
            </Text>
          </View>
        </View>
        <View className="shrink-0 flex-row items-center gap-2">
          <Button
            accessibilityLabel={searchName}
            disabled={disabled}
            size="sm"
            variant="secondary"
            onPress={onSearch}
          >
            {searchLabel}
          </Button>
          <IconButton
            disabled={disabled}
            icon="X"
            label={dismissName}
            tone="secondary"
            variant="ghost"
            onPress={onDismiss}
          />
        </View>
      </View>
    </View>
  );
}
