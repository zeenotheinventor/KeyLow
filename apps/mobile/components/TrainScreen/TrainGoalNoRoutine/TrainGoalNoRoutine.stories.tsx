import { View } from "react-native";

import { TrainGoalNoRoutine } from "./TrainGoalNoRoutine";

import type { Meta, StoryObj } from "@storybook/react-native";

const meta = {
  title: "Train/TrainGoalNoRoutine",
  component: TrainGoalNoRoutine,
  decorators: [
    (Story) => (
      <View className="p-4">
        <Story />
      </View>
    ),
  ],
  args: {
    state: "ready",
    // The boards' invented person: 3 days a week, 45 minutes a session.
    days: 3,
    minutes: 45,
    isLogDisabled: false,
    onBuild: () => undefined,
    onChangeAnswers: () => undefined,
    onCreateRoutine: () => undefined,
    onLogSession: () => undefined,
  },
} satisfies Meta<typeof TrainGoalNoRoutine>;

export default meta;

type Story = StoryObj<typeof meta>;

// The train.goal-no-routine board: a stored goal, nothing logged.
export const Ready: Story = {};

// The building board: the main button is busy and the other two are dimmed.
export const Building: Story = { args: { state: "building" } };

// The offline board: Build my routine is dimmed with its line, and Log a session is dimmed as it is offline today.
export const Offline: Story = { args: { state: "offline", isLogDisabled: true } };

// The cannot-build board: the warning tile, its own title and the three other buttons.
export const CannotBuild: Story = { args: { state: "cannot_build" } };

// One day a week reads "1 day".
export const OneDay: Story = { args: { days: 1 } };
