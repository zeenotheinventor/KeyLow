import { PHOTO_ASSISTANT_LEAD_LINES, PHOTO_RESULTS, PHOTO_SCREEN } from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import { photoAssistant, resetPhotoAssistant } from "./support/photoAssistantMock";
import { renderPhotoScreenWithAssistant } from "./support/photoAssistantRender";
import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { holdPhotoRead, photoRead, resetPhotoRead } from "./support/photoReadMock";
import { resetCameraMock } from "../support/expoCameraMock";

import type { PhotoClientOutcome } from "@keylow/core";

jest.mock(
  "expo-camera",
  () =>
    jest.requireActual<{ mockPhotoExpoCamera: unknown }>("./support/photoCameraMock")
      .mockPhotoExpoCamera,
);
jest.mock(
  "expo-file-system",
  () =>
    jest.requireActual<{ mockExpoFileSystem: unknown }>("./support/photoFileSystemMock")
      .mockExpoFileSystem,
);
jest.mock(
  "@keylow/api-client",
  () =>
    jest.requireActual<{ mockPhotoAssistantApiClient: unknown }>("./support/photoAssistantMock")
      .mockPhotoAssistantApiClient,
);
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
// The real provider renders nothing until the device reports its insets.
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);

// July, so that London is an hour ahead of the server's midnight UTC and the time is not "midnight".
const dayLimit: PhotoClientOutcome = {
  kind: "notice",
  notice: { code: "day_limit", resetsAt: "2026-07-09T00:00:00Z" },
};
const resting: PhotoClientOutcome = {
  kind: "notice",
  notice: { code: "resting", resumesOn: "2027-01-01" },
};
const switchedOff: PhotoClientOutcome = { kind: "notice", notice: { code: "switched_off" } };
const plus: PhotoClientOutcome = { kind: "notice", notice: { code: "plus" } };
const consentNeeded: PhotoClientOutcome = { kind: "notice", notice: { code: "consent_needed" } };

async function takePhotoAnsweredWith(outcome: PhotoClientOutcome) {
  photoRead.read.mockResolvedValue(outcome);
  const rendered = await renderPhotoScreenWithAssistant();
  await act(() => {
    photoCamera.props?.onCameraReady?.();
  });
  await rendered.user.press(screen.getByRole("button", { name: PHOTO_SCREEN.shutterName }));
  return rendered;
}

describe("the photo screen after the shutter, when the assistant answers with news", () => {
  beforeEach(() => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    resetPhotoAssistant();
    onlineManager.setOnline(true);
    photoAssistant.timeZone = "Europe/London";
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should show the day limit with the lead line and the time worded in the person's time zone", async () => {
    await takePhotoAnsweredWith(dayLimit);

    expect(screen.getByRole("heading", { name: "You have used today's turns" })).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.day_limit)).toBeOnTheScreen();
    expect(
      screen.getByText(
        "The assistant is back at 1 am. Logging, search and quick add work as normal.",
      ),
    ).toBeOnTheScreen();
  });

  it("should word the day limit in UTC for a profile with no time zone", async () => {
    photoAssistant.timeZone = null;
    await takePhotoAnsweredWith(dayLimit);

    expect(
      screen.getByText(
        "The assistant is back at midnight. Logging, search and quick add work as normal.",
      ),
    ).toBeOnTheScreen();
  });

  it("should show resting with the lead line and its date", async () => {
    await takePhotoAnsweredWith(resting);

    expect(
      screen.getByRole("heading", { name: "The assistant is resting until 1 January" }),
    ).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.resting)).toBeOnTheScreen();
    expect(
      screen.getByText(
        "It has reached this month's limit. Your conversations are kept. Everything else in Ki-Lo works as normal.",
      ),
    ).toBeOnTheScreen();
  });

  it("should show switched off with the lead line", async () => {
    await takePhotoAnsweredWith(switchedOff);

    expect(
      screen.getByRole("heading", { name: "The assistant is switched off for now" }),
    ).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.switched_off)).toBeOnTheScreen();
  });

  it("should show plus like switched off", async () => {
    await takePhotoAnsweredWith(plus);

    expect(
      screen.getByRole("heading", { name: "The assistant is part of Ki-Lo Plus" }),
    ).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.switched_off)).toBeOnTheScreen();
  });

  it.each([
    ["day limit", dayLimit],
    ["resting", resting],
    ["switched off", switchedOff],
    ["plus", plus],
  ])("should have Search instead as the one button of %s", async (_name, outcome) => {
    const { user, onSearchInstead } = await takePhotoAnsweredWith(outcome);

    expect(
      screen.queryByRole("button", { name: PHOTO_RESULTS.tryAgainAction }),
    ).not.toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Search instead" }));

    expect(onSearchInstead).toHaveBeenCalledTimes(1);
  });

  it("should show the consent card when the answer is that consent is needed", async () => {
    await takePhotoAnsweredWith(consentNeeded);

    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.consent_needed)).toBeOnTheScreen();
    expect(screen.getByText("Turn on the assistant")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Turn on" })).toBeOnTheScreen();
  });

  it("should show the failed board for a failed turn", async () => {
    await takePhotoAnsweredWith({ kind: "notice", notice: { code: "turn_failed" } });

    expect(screen.getByRole("heading", { name: PHOTO_RESULTS.failed.title })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Try again" })).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Search instead" })).toBeOnTheScreen();
  });

  it.each([
    ["day limit", dayLimit],
    ["resting", resting],
    ["switched off", switchedOff],
    ["plus", plus],
    ["consent needed", consentNeeded],
    ["a failed turn", { kind: "notice", notice: { code: "turn_failed" } } as const],
  ])("should drop the photo for %s", async (_name, outcome) => {
    await takePhotoAnsweredWith(outcome);

    expect(screen.queryByRole("img", { name: PHOTO_SCREEN.stillName })).not.toBeOnTheScreen();
    expect(screen.queryByRole("img", { name: PHOTO_SCREEN.cameraName })).not.toBeOnTheScreen();
  });

  it("should replace the reading state, where the photo was shown", async () => {
    const { settle } = holdPhotoRead();
    const { user } = await renderPhotoScreenWithAssistant();
    await act(() => {
      photoCamera.props?.onCameraReady?.();
    });
    await user.press(screen.getByRole("button", { name: PHOTO_SCREEN.shutterName }));
    expect(screen.getByRole("img", { name: PHOTO_SCREEN.stillName })).toBeOnTheScreen();

    settle(switchedOff);
    await screen.findByRole("heading", { name: "The assistant is switched off for now" });

    expect(screen.queryByRole("img", { name: PHOTO_SCREEN.stillName })).not.toBeOnTheScreen();
    expect(screen.queryByText(PHOTO_SCREEN.reading)).not.toBeOnTheScreen();
  });

  describe("on iOS, which says nothing of a status that appears", () => {
    it("should announce the day limit once, as its title and both lines", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      announce.mockClear();
      await takePhotoAnsweredWith(dayLimit);

      const words = `You have used today's turns. ${PHOTO_ASSISTANT_LEAD_LINES.day_limit} The assistant is back at 1 am. Logging, search and quick add work as normal.`;
      expect(announce.mock.calls.filter(([said]) => said === words)).toHaveLength(1);
    });

    it("should announce the consent board once, as its lead line and the card's title", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      announce.mockClear();
      await takePhotoAnsweredWith(consentNeeded);

      const words = `${PHOTO_ASSISTANT_LEAD_LINES.consent_needed}. Turn on the assistant`;
      expect(announce.mock.calls.filter(([said]) => said === words)).toHaveLength(1);
    });
  });

  it("should not have taken a second photo or kept the camera", async () => {
    await takePhotoAnsweredWith(switchedOff);

    expect(photoCamera.takePictureAsync).toHaveBeenCalledTimes(1);
    expect(photoRead.read).toHaveBeenCalledTimes(1);
  });
});
