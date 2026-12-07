import {
  PHOTO_ASSISTANT_LEAD_LINES,
  PHOTO_RESULTS,
  describeAssistantNotice,
} from "@keylow/core/copy";
import { View } from "react-native";

import { PhotoResult } from "./PhotoResult";

import type { PhotoResultProps } from "./types";
import type { Meta, StoryObj } from "@storybook/react-native";

// The person's own time zone and the server's sample answers. The time and the date are samples: the app fills
// them from the server's answer, as the assistant does.
const timeZone = "Europe/London";
const dayLimitNotice = describeAssistantNotice(
  { code: "day_limit", resetsAt: "2027-01-15T00:00:00Z" },
  timeZone,
);
const restingNotice = describeAssistantNotice(
  { code: "resting", resumesOn: "2027-01-01" },
  timeZone,
);
const longRestingNotice = describeAssistantNotice(
  { code: "resting", resumesOn: "2027-09-30" },
  timeZone,
);
const switchedOffNotice = describeAssistantNotice({ code: "switched_off" }, timeZone);

const tryAgain = { label: PHOTO_RESULTS.tryAgainAction, onPress: () => undefined };
const searchInstead = { label: PHOTO_RESULTS.searchInsteadAction, onPress: () => undefined };

// The four results the assistant gives have no second action: there is nothing to try again.
const assistantArgs = {
  tone: "neutral",
  mainAction: searchInstead,
  announce: "status",
} satisfies Partial<PhotoResultProps>;

const meta = {
  title: "UI/PhotoResult",
  component: PhotoResult,
  decorators: [
    (Story) => (
      // The result fills the space the camera was in, under the header, as the boards draw it.
      <View className="flex-1">
        <Story />
      </View>
    ),
  ],
  args: {
    tone: "neutral",
    mainAction: tryAgain,
    quietAction: searchInstead,
    announce: "status",
  },
} satisfies Meta<typeof PhotoResult>;

export default meta;

type Story = StoryObj<typeof meta>;

// `photo.result · no-food`
export const NoFood: Story = {
  args: {
    icon: "SearchX",
    title: PHOTO_RESULTS.noFood.title,
    lines: [PHOTO_RESULTS.noFood.body],
  },
};

// `photo.result · unclear`
export const Unclear: Story = {
  args: {
    icon: "CircleAlert",
    title: PHOTO_RESULTS.unclear.title,
    lines: [PHOTO_RESULTS.unclear.body],
  },
};

// `photo.result · failed`: the danger tile, announced as an alert.
export const Failed: Story = {
  args: {
    icon: "TriangleAlert",
    tone: "danger",
    title: PHOTO_RESULTS.failed.title,
    lines: [PHOTO_RESULTS.failed.body],
    announce: "alert",
  },
};

// `photo.result · too-large`
export const TooLarge: Story = {
  args: {
    icon: "CircleAlert",
    title: PHOTO_RESULTS.tooLarge.title,
    lines: [PHOTO_RESULTS.tooLarge.body],
  },
};

// `photo.result · offline`: the two lines.
export const Offline: Story = {
  args: {
    icon: "WifiOff",
    title: PHOTO_RESULTS.offline.title,
    lines: [PHOTO_RESULTS.offline.body, PHOTO_RESULTS.offline.hint],
  },
};

// `photo.result · day-limit`: the new line first, then the assistant's own words.
export const DayLimit: Story = {
  args: {
    ...assistantArgs,
    icon: "Clock",
    title: dayLimitNotice.title,
    lines: [PHOTO_ASSISTANT_LEAD_LINES.day_limit, dayLimitNotice.body],
    quietAction: undefined,
  },
};

// `photo.result · resting`: its title breaks onto a second line.
export const Resting: Story = {
  args: {
    ...assistantArgs,
    icon: "Moon",
    title: restingNotice.title,
    lines: [PHOTO_ASSISTANT_LEAD_LINES.resting, restingNotice.body],
    quietAction: undefined,
  },
};

// `photo.result · switched-off`: its title breaks onto a second line.
export const SwitchedOff: Story = {
  args: {
    ...assistantArgs,
    icon: "PowerOff",
    title: switchedOffNotice.title,
    lines: [PHOTO_ASSISTANT_LEAD_LINES.switched_off, switchedOffNotice.body],
    quietAction: undefined,
  },
};

// The longest title the app words, on two lines and wrapping at the width less 32 on each side.
export const LongTitle: Story = {
  args: {
    ...assistantArgs,
    icon: "Moon",
    title: longRestingNotice.title,
    lines: [PHOTO_ASSISTANT_LEAD_LINES.resting, longRestingNotice.body],
    quietAction: undefined,
  },
};
