import { PHOTO_SCREEN } from "@keylow/core/copy";
import { View } from "react-native";

import { ShutterButton } from "./ShutterButton";

import type { Meta, StoryObj } from "@storybook/react-native";

const meta = {
  title: "UI/ShutterButton",
  component: ShutterButton,
  decorators: [
    (Story) => (
      // The panel under the camera, as the `photo.capture` board draws it: the button in the middle.
      <View className="flex-1 items-center justify-center">
        <Story />
      </View>
    ),
  ],
  args: { label: PHOTO_SCREEN.shutterName, onPress: () => undefined },
} satisfies Meta<typeof ShutterButton>;

export default meta;

type Story = StoryObj<typeof meta>;

// The `photo.capture` board: a 72 point ring and a 56 point disc, both in the accent, with no words.
export const Idle: Story = {};

// The board draws no pressed look of its own, so a press is the kit's: the button compresses and the overlay
// shows. A story cannot hold a finger down, so this is the idle button to hold down on a device.
export const Pressed: Story = {};

// Dimmed to 40 percent while the photo is being taken or read, and it stops responding.
export const Disabled: Story = { args: { disabled: true } };
