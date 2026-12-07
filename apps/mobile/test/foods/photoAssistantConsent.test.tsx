import {
  ASSISTANT_CONSENT_CARD,
  ASSISTANT_OFFLINE,
  LEGAL_URLS,
  PHOTO_ASSISTANT_LEAD_LINES,
  PHOTO_CAMERA_PERMISSION,
  PHOTO_SCREEN,
  SAVE_FAILED_BANNER,
} from "@keylow/core/copy";
import { onlineManager } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react-native";
import { Linking } from "react-native";

import {
  answerStatus,
  makeTurnOnFail,
  makeTurnOnPend,
  makeTurnOnSucceed,
  photoAssistant,
  resetPhotoAssistant,
} from "./support/photoAssistantMock";
import { renderPhotoScreenWithAssistant } from "./support/photoAssistantRender";
import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { photoRead, resetPhotoRead } from "./support/photoReadMock";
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

const turnOnButton = () => screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.turnOnLabel });

describe("the photo screen when the assistant is not turned on", () => {
  let openUrl: jest.SpyInstance;

  beforeEach(() => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    resetPhotoAssistant();
    onlineManager.setOnline(true);
    openUrl = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("before the camera", () => {
    beforeEach(async () => {
      await answerStatus({ code: "consent_needed" });
    });

    it("should show the lead line over the shipped consent card, with no camera", async () => {
      await renderPhotoScreenWithAssistant();

      expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.consent_needed)).toBeOnTheScreen();
      expect(screen.getByText(ASSISTANT_CONSENT_CARD.title)).toBeOnTheScreen();
      for (const paragraph of ASSISTANT_CONSENT_CARD.paragraphs) {
        expect(screen.getByText(paragraph)).toBeOnTheScreen();
      }
      expect(screen.getByText(ASSISTANT_CONSENT_CARD.smallPrint)).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.privacyLinkLabel }),
      ).toBeOnTheScreen();
      expect(turnOnButton()).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.notNowLabel }),
      ).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
      expect(photoCamera.takePictureAsync).not.toHaveBeenCalled();
    });

    it("should keep the header, so Back and Close leave", async () => {
      const { user, onLeave } = await renderPhotoScreenWithAssistant();

      await user.press(screen.getByRole("button", { name: PHOTO_SCREEN.backName }));

      expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it("should call the consent once on Turn on, as the assistant does", async () => {
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(turnOnButton());

      expect(photoAssistant.consent.mutate).toHaveBeenCalledTimes(1);
      expect(photoAssistant.consent.mutate).toHaveBeenCalledWith({ on: true }, expect.anything());
    });

    it("should show the camera once the assistant is turned on", async () => {
      makeTurnOnSucceed();
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(turnOnButton());

      expect(await screen.findByRole("img", { name: PHOTO_SCREEN.cameraName })).toBeOnTheScreen();
      expect(photoCamera.props).toBeDefined();
      expect(screen.queryByText(ASSISTANT_CONSENT_CARD.title)).not.toBeOnTheScreen();
    });

    it("should show the camera permission screen once turned on, when the camera was never asked for", async () => {
      cameraMock.permission = permissions.undetermined;
      makeTurnOnSucceed();
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(turnOnButton());

      expect(
        await screen.findByRole("heading", { name: PHOTO_CAMERA_PERMISSION.ask.title }),
      ).toBeOnTheScreen();
    });

    it("should leave on Not now", async () => {
      const { user, onLeave } = await renderPhotoScreenWithAssistant();

      await user.press(screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.notNowLabel }));

      expect(onLeave).toHaveBeenCalledTimes(1);
    });

    it("should open the privacy policy", async () => {
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(
        screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.privacyLinkLabel }),
      );

      expect(openUrl).toHaveBeenCalledWith(LEGAL_URLS.privacy);
    });

    it("should keep the card, and say the save failed, when Turn on is refused", async () => {
      makeTurnOnFail();
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(turnOnButton());

      expect(screen.getByText(SAVE_FAILED_BANNER)).toBeOnTheScreen();
      expect(turnOnButton()).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
    });

    it("should have Turn on busy while it saves, and ignore another press", async () => {
      makeTurnOnPend();
      const { user } = await renderPhotoScreenWithAssistant();

      await user.press(
        screen.getByRole("button", {
          name: new RegExp(ASSISTANT_CONSENT_CARD.turnOnLabel),
          busy: true,
        }),
      );

      expect(photoAssistant.consent.mutate).not.toHaveBeenCalled();
    });
  });

  describe("after the shutter", () => {
    async function takePhotoAnsweredWithConsentNeeded() {
      photoRead.read.mockResolvedValue({ kind: "notice", notice: { code: "consent_needed" } });
      const rendered = await renderPhotoScreenWithAssistant();
      await act(() => {
        photoCamera.props?.onCameraReady?.();
      });
      await rendered.user.press(screen.getByRole("button", { name: PHOTO_SCREEN.shutterName }));
      return rendered;
    }

    it("should show the card, and Turn on goes back to the camera", async () => {
      makeTurnOnSucceed();
      const { user } = await takePhotoAnsweredWithConsentNeeded();
      expect(screen.getByText(PHOTO_ASSISTANT_LEAD_LINES.consent_needed)).toBeOnTheScreen();

      await user.press(turnOnButton());

      expect(await screen.findByRole("img", { name: PHOTO_SCREEN.cameraName })).toBeOnTheScreen();
      expect(screen.queryByText(ASSISTANT_CONSENT_CARD.title)).not.toBeOnTheScreen();
    });

    it("should leave on Not now", async () => {
      const { user, onLeave } = await takePhotoAnsweredWithConsentNeeded();

      await user.press(screen.getByRole("button", { name: ASSISTANT_CONSENT_CARD.notNowLabel }));

      expect(onLeave).toHaveBeenCalledTimes(1);
    });
  });
});

describe("the photo screen's consent card while offline", () => {
  it("should say it cannot be turned on, and press nothing", async () => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    resetPhotoAssistant();
    onlineManager.setOnline(true);
    await answerStatus({ code: "consent_needed" });
    const { user } = await renderPhotoScreenWithAssistant();
    await act(() => {
      onlineManager.setOnline(false);
    });

    expect(screen.getByText(ASSISTANT_OFFLINE.title)).toBeOnTheScreen();
    await user.press(turnOnButton());

    expect(photoAssistant.consent.mutate).not.toHaveBeenCalled();
  });
});
