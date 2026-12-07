import { PHOTO_ASSISTANT_LEAD_LINES, PHOTO_SCREEN } from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react-native";

import {
  answerStatus,
  failStatus,
  leaveStatusUnanswered,
  resetPhotoAssistant,
} from "./support/photoAssistantMock";
import { renderPhotoScreenWithAssistant } from "./support/photoAssistantRender";
import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { resetPhotoRead } from "./support/photoReadMock";
import { ASSISTANT_STATUS_WAIT_MS } from "../../components/PhotoCapture";
import { cameraMock, permissions, resetCameraMock } from "../support/expoCameraMock";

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

const searchInstead = () => screen.getByRole("button", { name: "Search instead" });

describe("the photo screen before the camera", () => {
  beforeEach(() => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    resetPhotoAssistant();
    onlineManager.setOnline(true);
  });

  describe("an assistant that is switched off", () => {
    it("should show the board and its lead line, with no camera and no photo taken", async () => {
      await answerStatus({ code: "switched_off" });
      await renderPhotoScreenWithAssistant();

      expect(
        screen.getByRole("heading", { name: "The assistant is switched off for now" }),
      ).toBeOnTheScreen();
      expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.switched_off)).toBeOnTheScreen();
      expect(
        screen.getByText("Try again later. Everything else in Ki-Lo works as normal."),
      ).toBeOnTheScreen();
      expect(screen.queryByRole("img", { name: PHOTO_SCREEN.cameraName })).not.toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: PHOTO_SCREEN.shutterName }),
      ).not.toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
      expect(photoCamera.takePictureAsync).not.toHaveBeenCalled();
    });

    it("should have Search instead as its one button, and nothing to try again", async () => {
      await answerStatus({ code: "switched_off" });
      const { user, onSearchInstead } = await renderPhotoScreenWithAssistant();

      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeOnTheScreen();
      await user.press(searchInstead());

      expect(onSearchInstead).toHaveBeenCalledTimes(1);
    });
  });

  it("should draw plus like switched off, with the assistant's own words for it", async () => {
    await answerStatus({ code: "plus" });
    await renderPhotoScreenWithAssistant();

    expect(
      screen.getByRole("heading", { name: "The assistant is part of Ki-Lo Plus" }),
    ).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.switched_off)).toBeOnTheScreen();
    expect(searchInstead()).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeOnTheScreen();
    expect(photoCamera.props).toBeUndefined();
  });

  it("should show the board before the camera permission is asked for", async () => {
    cameraMock.permission = permissions.denied;
    await answerStatus({ code: "switched_off" });
    await renderPhotoScreenWithAssistant();

    expect(
      screen.getByRole("heading", { name: "The assistant is switched off for now" }),
    ).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Open settings" })).not.toBeOnTheScreen();
  });

  it("should show the offline board first, as it did before the assistant was asked", async () => {
    onlineManager.setOnline(false);
    await answerStatus({ code: "switched_off" });
    await renderPhotoScreenWithAssistant();

    expect(screen.getByRole("heading", { name: "You're offline" })).toBeOnTheScreen();
  });

  it.each([
    ["an open assistant", null],
    [
      "a day limit, which only the server's answer to a photo decides",
      { code: "day_limit", resetsAt: "2026-12-09T00:00:00Z" } as const,
    ],
    ["a resting assistant", { code: "resting", resumesOn: "2027-01-01" } as const],
  ])("should go on to the camera for %s", async (_name, notice) => {
    await answerStatus(notice);
    await renderPhotoScreenWithAssistant();

    expect(screen.getByRole("img", { name: PHOTO_SCREEN.cameraName })).toBeOnTheScreen();
    expect(photoCamera.props).toBeDefined();
  });

  describe("until the status is known", () => {
    it("should show the empty camera area, with no camera and a shutter that does not work", async () => {
      leaveStatusUnanswered();
      await renderPhotoScreenWithAssistant();

      expect(screen.getByRole("img", { name: PHOTO_SCREEN.cameraName })).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
      expect(screen.getByRole("button", { name: PHOTO_SCREEN.shutterName })).toBeDisabled();
    });

    it("should never flash the camera up before a board", async () => {
      leaveStatusUnanswered();
      await renderPhotoScreenWithAssistant();

      await answerStatus({ code: "switched_off" });

      expect(photoCamera.props).toBeUndefined();
      expect(
        screen.getByRole("heading", { name: "The assistant is switched off for now" }),
      ).toBeOnTheScreen();
    });

    it("should start the camera when the status answers that the assistant is open", async () => {
      leaveStatusUnanswered();
      await renderPhotoScreenWithAssistant();

      await answerStatus(null);

      expect(photoCamera.props).toBeDefined();
    });

    it("should go on to the camera when the status cannot be read", async () => {
      failStatus();
      await renderPhotoScreenWithAssistant();

      expect(photoCamera.props).toBeDefined();
    });

    it("should go on to the camera when the status never answers", async () => {
      leaveStatusUnanswered();
      jest.useFakeTimers();
      try {
        await renderPhotoScreenWithAssistant();
        expect(photoCamera.props).toBeUndefined();

        await act(() => jest.advanceTimersByTimeAsync(ASSISTANT_STATUS_WAIT_MS));

        expect(photoCamera.props).toBeDefined();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it("should replace the camera with the board when the status changes while the screen is open", async () => {
    await renderPhotoScreenWithAssistant();
    expect(photoCamera.props).toBeDefined();

    await answerStatus({ code: "switched_off" });

    expect(screen.queryByRole("img", { name: PHOTO_SCREEN.cameraName })).not.toBeOnTheScreen();
    expect(
      screen.getByRole("heading", { name: "The assistant is switched off for now" }),
    ).toBeOnTheScreen();
  });
});
