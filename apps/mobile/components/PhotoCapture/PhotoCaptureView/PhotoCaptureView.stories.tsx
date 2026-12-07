import { describePhotoNotice } from "@keylow/core";
import { View } from "react-native";

import { PhotoCaptureView } from "./PhotoCaptureView";
import { ConsentNeeded as ConsentNeededView } from "../ConsentNeeded";

import type { Meta, StoryObj } from "@storybook/react-native";

// A small synthetic picture, a blur of colour that is not a photo of anything. The reading story needs a still
// to dim, and no photo file is kept in the repository for it.
const syntheticStill =
  "/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAACKADAAQAAAABAAAACAAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgACAAIAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMACQkJCQkJEAkJEBYQEBAWHhYWFhYeJh4eHh4eJi4mJiYmJiYuLi4uLi4uLjc3Nzc3N0BAQEBASEhISEhISEhISP/bAEMBCwwMEhESHxERH0szKjNLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS//dAAQAAf/aAAwDAQACEQMRAD8Ap2dn04rS+x+1Fn2rTrxqlSXMaYOrL2SP/9k=";

const noop = () => undefined;

// Switch the theme in the Storybook panel to see each board in dark and in light. The phone has no camera for
// these, so the Camera view is its empty colour, as the simulator draws it.
const meta = {
  title: "PhotoCapture/PhotoCaptureView",
  component: PhotoCaptureView,
  decorators: [
    (Story) => (
      <View className="flex-1">
        <Story />
      </View>
    ),
  ],
  args: {
    screen: "capture",
    onTakePhoto: noop,
    onCancel: noop,
    onAllowCamera: noop,
    onOpenSettings: noop,
    onTryAgain: noop,
    onSearchInstead: noop,
    onLeave: noop,
  },
} satisfies Meta<typeof PhotoCaptureView>;

export default meta;

type Story = StoryObj<typeof meta>;

// `photo.capture`
export const Capture: Story = {};

// `photo.capture · permission-ask`
export const PermissionAsk: Story = { args: { screen: "permission-ask" } };

// `photo.capture · permission-denied`: Open settings and the quiet Search instead.
export const PermissionDenied: Story = { args: { screen: "permission-denied" } };

// `photo.reading`: the still, dimmed, the status and Cancel in the shutter panel's height.
export const Reading: Story = { args: { screen: "reading", photoBase64: syntheticStill } };

// `photo.result · no-food`
export const NoFood: Story = { args: { screen: "no_food" } };

// `photo.result · unclear`
export const Unclear: Story = { args: { screen: "unclear" } };

// `photo.result · failed`: the danger tile, announced as an alert.
export const Failed: Story = { args: { screen: "failed" } };

// `photo.result · too-large`
export const TooLarge: Story = { args: { screen: "too_large" } };

// `photo.result · offline`: the two lines.
export const Offline: Story = { args: { screen: "offline" } };

// The four boards that speak for the assistant use its own words, with a made-up time and a made-up date. July's
// midnight in UTC is 1 am in London, so the day limit reads "1 am".
const storyTimeZone = "Europe/London";

// `photo.result · day-limit`: Search instead is the main and only button.
export const DayLimit: Story = {
  args: {
    screen: "day_limit",
    assistantWords: describePhotoNotice(
      { screen: "day_limit", resetsAt: "2026-07-09T00:00:00Z" },
      storyTimeZone,
    ),
  },
};

// `photo.result · resting`
export const Resting: Story = {
  args: {
    screen: "resting",
    assistantWords: describePhotoNotice(
      { screen: "resting", resumesOn: "2027-01-01" },
      storyTimeZone,
    ),
  },
};

// `photo.result · switched-off`
export const SwitchedOff: Story = {
  args: {
    screen: "switched_off",
    assistantWords: describePhotoNotice({ screen: "switched_off" }, storyTimeZone),
  },
};

// Plus has no board of its own: it is drawn like switched off, with the assistant's own words for it.
export const Plus: Story = {
  args: {
    screen: "plus",
    assistantWords: describePhotoNotice({ screen: "plus" }, storyTimeZone),
  },
};

// `photo.result · consent-needed`: the lead line over the assistant's own consent card. The board draws the card
// only, with nothing saved, so it makes no call. Turn on and Not now do nothing here. The card is drawn by the
// story and not passed as an arg, because a React element is not something the Storybook panel can edit.
export const ConsentNeeded: Story = {
  args: { screen: "consent_needed" },
  render: (args) => (
    <PhotoCaptureView
      {...args}
      consent={<ConsentNeededView isOnline isTurningOn={false} onNotNow={noop} onTurnOn={noop} />}
    />
  ),
};
