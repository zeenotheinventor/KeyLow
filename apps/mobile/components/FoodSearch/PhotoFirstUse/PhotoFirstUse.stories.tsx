import { View } from "react-native";

import { PhotoFirstUse } from "./PhotoFirstUse";

import type { Meta, StoryObj } from "@storybook/react-native";

// The `photo.first-use` board. Switch the theme in the Storybook panel to see it in dark and in light.
const meta = {
  title: "FoodSearch/PhotoFirstUse",
  component: PhotoFirstUse,
  decorators: [
    (Story) => (
      <View className="flex-1">
        <Story />
      </View>
    ),
  ],
  args: { open: true, onContinue: () => undefined, onClose: () => undefined },
} satisfies Meta<typeof PhotoFirstUse>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
