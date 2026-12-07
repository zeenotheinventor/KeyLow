import { View } from "react-native";

import { Button } from "../Button";
import { useGroupedRowPosition } from "../GroupedList";
import { Icon } from "../Icon";
import { IconButton } from "../IconButton";
import { Text } from "../Text";

import type { PlateNotFoundRowProps } from "./types";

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

  return (
    <View className={isFirst ? "" : "border-t border-border"}>
      {/* The row wraps: at the largest text sizes the buttons drop under the words, to the right, rather than squeezing the words away. */}
      <View className="flex-row flex-wrap items-center justify-end gap-2 py-2 pl-3 pr-1">
        {/* The buttons dim themselves when disabled, so only the words are dimmed here. */}
        <View
          className={`min-h-[48px] min-w-0 shrink grow basis-[120px] justify-center gap-[2px] ${disabled ? "opacity-40" : ""}`}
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
