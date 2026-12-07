import {
  PHOTO_PLATE,
  PLATE,
  describeDismissNotFound,
  describeSearchForNotFound,
} from "@keylow/core/copy";
import { View } from "react-native";

import { BottomSheet } from "../BottomSheet";
import { GroupedList } from "../GroupedList";
import { PlateNotFoundRow } from "./PlateNotFoundRow";

import type { PlateNotFoundRowProps } from "./types";
import type { Meta, StoryObj } from "@storybook/react-native";

function sampleArgs(words: string): PlateNotFoundRowProps {
  return {
    words,
    line: PHOTO_PLATE.notFoundLine,
    searchLabel: PHOTO_PLATE.searchForItAction,
    searchName: describeSearchForNotFound(words),
    dismissName: describeDismissNotFound(words),
    onSearch: () => undefined,
    onDismiss: () => undefined,
  };
}

const meta = {
  title: "UI/PlateNotFoundRow",
  component: PlateNotFoundRow,
  decorators: [
    (Story) => (
      <View className="flex-1 justify-center p-4">
        <GroupedList hidesTitle title={PLATE.rowsLabel}>
          <Story />
        </GroupedList>
      </View>
    ),
  ],
  // The green sauce row of the `plate · from-photo-not-found` board.
  args: sampleArgs("green sauce"),
} satisfies Meta<typeof PlateNotFoundRow>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// Words too long for the row stay on one line and end in an ellipsis, so the two buttons keep their place.
export const LongWords: Story = {
  args: sampleArgs("a herby green sauce with garlic and a little lemon from the side of the plate"),
};

// While the plate is being logged: the words dim to 40 percent and the two buttons dim themselves, the hairline above stays at full strength, and nothing responds.
export const Disabled: Story = { args: { disabled: true } };

// The row inside the plate's sheet, as the board draws it.
export const InBottomSheet: Story = {
  decorators: [
    (Story) => (
      <View className="flex-1">
        <Story />
      </View>
    ),
  ],
  render: (args) => (
    <BottomSheet open title={PLATE.title} onClose={() => undefined}>
      <GroupedList hidesTitle title={PLATE.rowsLabel}>
        <PlateNotFoundRow {...args} />
      </GroupedList>
    </BottomSheet>
  ),
};
