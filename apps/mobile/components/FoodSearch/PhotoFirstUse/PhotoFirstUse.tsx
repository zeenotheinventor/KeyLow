import { PHOTO_FIRST_USE } from "@keylow/core/copy";
import { View } from "react-native";

import { BottomSheet, Button, Text } from "../../ui";

import type { PhotoFirstUseProps } from "./types";

/**
 * The notice before the first photo on a phone, as the `photo.first-use` board draws it: where the photo goes,
 * what to keep out of the shot, and Continue above Not now. It is a sheet at the height of its contents.
 */
export function PhotoFirstUse({ open, onContinue, onClose }: PhotoFirstUseProps) {
  return (
    <BottomSheet open={open} title={PHOTO_FIRST_USE.title} onClose={onClose}>
      <View className="gap-2">
        <Text>{PHOTO_FIRST_USE.body}</Text>
        <Text tone="secondary">{PHOTO_FIRST_USE.tip}</Text>
      </View>
      <View className="mt-5 gap-2">
        <Button fullWidth size="lg" onPress={onContinue}>
          {PHOTO_FIRST_USE.continueAction}
        </Button>
        <Button fullWidth size="lg" variant="ghost" onPress={onClose}>
          {PHOTO_FIRST_USE.notNowAction}
        </Button>
      </View>
    </BottomSheet>
  );
}
