import { ScrollView, View } from "react-native";

import { Button } from "../Button";
import { Icon } from "../Icon";
import { Text } from "../Text";

import type { PhotoResultProps, PhotoResultTone } from "./types";
import type { IconTone } from "../Icon";

// The classes are written out so Tailwind sees them. The danger tile is the danger colour on its muted fill.
const tiles: Record<PhotoResultTone, { tileClassName: string; iconTone: IconTone }> = {
  neutral: { tileClassName: "bg-surface-raised", iconTone: "muted" },
  danger: { tileClassName: "bg-danger-muted", iconTone: "danger" },
};

/**
 * The one result pattern of the photo flow, as the `photo.result` boards draw it: it fills the space the
 * camera was in and sits in the middle of it, 32 points from each side, with the words a little above
 * the centre. The title and the lines are announced once when it appears, and the buttons stay outside
 * that group where a screen reader can reach them.
 */
export function PhotoResult({
  icon,
  tone = "neutral",
  title,
  lines,
  mainAction,
  quietAction,
  announce,
}: PhotoResultProps) {
  const look = tiles[tone];

  return (
    // The content fills the space and sits in the middle of it, and scrolls when large text makes it taller. The
    // 96 points under the words lift them above the centre, as the boards draw it.
    <ScrollView
      alwaysBounceVertical={false}
      className="min-h-0 flex-1"
      contentContainerClassName="grow items-center justify-center gap-2 px-8 pb-[96px]"
    >
      <View
        aria-hidden
        className={`mb-2 h-[56px] w-[56px] items-center justify-center rounded-medium ${look.tileClassName}`}
      >
        <Icon name={icon} size="xl" tone={look.iconTone} />
      </View>
      <View
        accessible
        aria-live={announce === "alert" ? "assertive" : "polite"}
        className="items-center gap-2"
        role={announce}
      >
        <Text className="text-center" role="heading" variant="h2">
          {title}
        </Text>
        {/* The lines are fixed for the life of the screen and never reordered, so the index is a stable key. */}
        {lines.map((line, index) => (
          <Text key={index} className="text-center" tone="secondary">
            {line}
          </Text>
        ))}
      </View>
      <View className="mt-4 w-full gap-2">
        <Button fullWidth size="lg" variant="primary" onPress={mainAction.onPress}>
          {mainAction.label}
        </Button>
        {quietAction === undefined ? null : (
          <Button fullWidth size="lg" variant="ghost" onPress={quietAction.onPress}>
            {quietAction.label}
          </Button>
        )}
      </View>
    </ScrollView>
  );
}
