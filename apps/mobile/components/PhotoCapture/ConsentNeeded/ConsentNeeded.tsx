import { PHOTO_ASSISTANT_LEAD_LINES } from "@keylow/core/copy";
import { ScrollView } from "react-native";

import { ConsentCard } from "../../AssistantSheet/ConsentCard";
import { Text } from "../../ui";

import type { ConsentNeededProps } from "./types";

/**
 * The photo screen's `photo.result · consent-needed` board: the line that says why a photo is answered with
 * news about the assistant, over the assistant's own consent card, exactly as the sheet shows it. The card is
 * the tallest thing in the flow, so the board scrolls where a short phone or large text leaves too little room,
 * and its end stays clear of the bottom inset.
 */
export function ConsentNeeded({ isOnline, isTurningOn, onTurnOn, onNotNow }: ConsentNeededProps) {
  return (
    <ScrollView
      alwaysBounceVertical={false}
      className="min-h-0 flex-1"
      contentContainerClassName="gap-3 px-4 pb-[var(--inset-bottom)] pt-2"
    >
      <Text className="px-1" tone="secondary">
        {PHOTO_ASSISTANT_LEAD_LINES.consent_needed}
      </Text>
      <ConsentCard
        isOnline={isOnline}
        isTurningOn={isTurningOn}
        onNotNow={onNotNow}
        onTurnOn={onTurnOn}
      />
    </ScrollView>
  );
}
