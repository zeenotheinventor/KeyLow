import { keys } from "@keylow/api-client";
import { PHOTO_CAMERA_PERMISSION, PHOTO_RESULTS, PHOTO_SCREEN } from "@keylow/core/copy";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo, AppState, Linking, Platform } from "react-native";

import {
  fakeBase64,
  fakePicture,
  fakePictureUri,
  fakePictureWithoutBase64,
  photoCamera,
  resetPhotoCamera,
} from "./support/photoCameraMock";
import { fileSystem, resetFileSystem } from "./support/photoFileSystemMock";
import { holdPhotoRead, photoRead, resetPhotoRead } from "./support/photoReadMock";
import { PICTURE_SIZES_WAIT_MS, PhotoCapture } from "../../components/PhotoCapture";
import { ThemeProvider } from "../../lib/theme";
import { cameraMock, permissions, resetCameraMock } from "../support/expoCameraMock";

import type { PhotoClientOutcome, PhotoReadItem } from "@keylow/core";
import type { ReactNode } from "react";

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
    jest.requireActual<{ mockPhotoApiClient: unknown }>("./support/photoReadMock")
      .mockPhotoApiClient,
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

const queryClient = new QueryClient();
let invalidateQueries: jest.SpyInstance;

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider fixedPreference="dark">{children}</ThemeProvider>
    </QueryClientProvider>
  );
}

const noodles: PhotoReadItem = { status: "not_found", words: "noodles", grams: 150 };

async function renderPhotoScreen() {
  const onFoods = jest.fn();
  const onSearchInstead = jest.fn();
  const onLeave = jest.fn();
  const user = userEvent.setup();
  const view = await render(
    <PhotoCapture onFoods={onFoods} onLeave={onLeave} onSearchInstead={onSearchInstead} />,
    { wrapper: Providers },
  );
  return { user, onFoods, onSearchInstead, onLeave, ...view };
}

// The camera tells the screen it is ready, and the screen then asks which picture sizes it has.
async function makeCameraReady() {
  await act(() => {
    photoCamera.props?.onCameraReady?.();
  });
}

async function renderReadyCamera() {
  const rendered = await renderPhotoScreen();
  await makeCameraReady();
  return rendered;
}

const takePhotoButton = () => screen.getByRole("button", { name: PHOTO_SCREEN.shutterName });

describe("photo screen", () => {
  beforeEach(() => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    onlineManager.setOnline(true);
    invalidateQueries = jest.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("camera permission", () => {
    it("should explain the camera and offer to ask, when the permission was never asked", async () => {
      cameraMock.permission = permissions.undetermined;
      const { user } = await renderPhotoScreen();

      expect(screen.getByRole("heading", { name: "Camera access" })).toBeOnTheScreen();
      expect(screen.getByText(PHOTO_CAMERA_PERMISSION.ask.body)).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();

      await user.press(screen.getByRole("button", { name: "Allow camera" }));

      expect(cameraMock.requestPermission).toHaveBeenCalledTimes(1);
    });

    it("should offer the settings and Search instead when the camera was refused for good", async () => {
      cameraMock.permission = permissions.denied;
      const openSettings = jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
      const { user, onSearchInstead } = await renderPhotoScreen();

      expect(screen.getByRole("heading", { name: "Camera access is off" })).toBeOnTheScreen();
      expect(screen.getByText(PHOTO_CAMERA_PERMISSION.denied.body)).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();

      await user.press(screen.getByRole("button", { name: "Open settings" }));
      expect(openSettings).toHaveBeenCalledTimes(1);

      await user.press(screen.getByRole("button", { name: "Search instead" }));
      expect(onSearchInstead).toHaveBeenCalledTimes(1);
    });

    it("should show the camera when the person comes back from the settings with access", async () => {
      cameraMock.permission = permissions.denied;
      let onAppStateChange: ((state: "active") => void) | undefined;
      jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
        onAppStateChange = listener;
        return { remove: jest.fn() };
      });
      await renderPhotoScreen();
      expect(screen.getByRole("heading", { name: "Camera access is off" })).toBeOnTheScreen();

      await act(() => {
        onAppStateChange?.("active");
      });

      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
    });

    it("should show nothing under the header while the permission is not known", async () => {
      cameraMock.permission = null;
      await renderPhotoScreen();

      expect(screen.getByRole("heading", { name: PHOTO_SCREEN.title })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Allow camera" })).not.toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
    });
  });

  describe("the camera", () => {
    it("should show the back camera in picture mode, named, with the hint and the shutter", async () => {
      await renderPhotoScreen();

      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
      expect(screen.getByText(PHOTO_SCREEN.hint)).toBeOnTheScreen();
      expect(takePhotoButton()).toBeOnTheScreen();
      expect(photoCamera.props).toMatchObject({ facing: "back", mode: "picture" });
    });

    it("should have no torch, no zoom and no library button", async () => {
      await renderPhotoScreen();

      const [back, close, shutter, ...others] = screen.getAllByRole("button");
      expect(back).toHaveAccessibleName("Back to search");
      expect(close).toHaveAccessibleName("Close");
      expect(shutter).toHaveAccessibleName("Take photo");
      expect(others).toHaveLength(0);
      expect(photoCamera.props?.enableTorch).toBeUndefined();
      expect(photoCamera.props?.zoom).toBeUndefined();
    });

    it("should ask for the picture size the contract chooses once the camera is ready", async () => {
      await renderPhotoScreen();
      expect(photoCamera.props?.pictureSize).toBeUndefined();

      await makeCameraReady();

      expect(photoCamera.props?.pictureSize).toBe("1280x720");
    });

    it("should leave the picture size unset when the camera lists no size", async () => {
      photoCamera.getAvailablePictureSizesAsync.mockResolvedValue(["Photo", "High"]);
      await renderReadyCamera();

      expect(photoCamera.props?.pictureSize).toBeUndefined();
    });

    it("should enable the shutter, with no size chosen, when the sizes cannot be read", async () => {
      photoCamera.getAvailablePictureSizesAsync.mockRejectedValue(new Error("synthetic failure"));
      await renderReadyCamera();

      expect(takePhotoButton()).toBeEnabled();
      expect(photoCamera.props?.pictureSize).toBeUndefined();
    });

    it("should enable the shutter, with no size chosen, when the sizes never arrive", async () => {
      photoCamera.getAvailablePictureSizesAsync.mockReturnValue(new Promise(() => undefined));
      await renderPhotoScreen();
      jest.useFakeTimers();
      try {
        await makeCameraReady();
        expect(takePhotoButton()).toBeDisabled();

        await act(() => jest.advanceTimersByTimeAsync(PICTURE_SIZES_WAIT_MS));

        expect(takePhotoButton()).toBeEnabled();
        expect(photoCamera.props?.pictureSize).toBeUndefined();
      } finally {
        jest.useRealTimers();
      }
    });

    it("should read the sizes once when the camera says it is ready a second time", async () => {
      await renderReadyCamera();
      expect(photoCamera.props?.pictureSize).toBe("1280x720");
      photoCamera.getAvailablePictureSizesAsync.mockResolvedValue(["640x480"]);

      await makeCameraReady();

      expect(photoCamera.getAvailablePictureSizesAsync).toHaveBeenCalledTimes(1);
      expect(photoCamera.props?.pictureSize).toBe("1280x720");
      expect(takePhotoButton()).toBeEnabled();
    });

    it("should not take a photo until the camera is ready", async () => {
      const { user } = await renderPhotoScreen();

      await user.press(takePhotoButton());

      expect(photoCamera.takePictureAsync).not.toHaveBeenCalled();
    });
  });

  describe("taking a photo", () => {
    it("should take one photo at quality 0.7 with base64 and no Exif", async () => {
      holdPhotoRead();
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(photoCamera.takePictureAsync).toHaveBeenCalledTimes(1);
      expect(photoCamera.takePictureAsync).toHaveBeenCalledWith({
        quality: 0.7,
        base64: true,
        exif: false,
      });
    });

    it("should delete the file the camera wrote before the read starts", async () => {
      holdPhotoRead();
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(fileSystem.deletedFiles).toHaveBeenCalledWith(fakePictureUri);
      expect(photoRead.read).toHaveBeenCalledTimes(1);
      const [deleteOrder] = fileSystem.deletedFiles.mock.invocationCallOrder;
      const [readOrder] = photoRead.read.mock.invocationCallOrder;
      expect(deleteOrder).toBeLessThan(readOrder ?? 0);
    });

    it("should send the camera's base64 as it came, with a signal", async () => {
      holdPhotoRead();
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      const [sentBase64, options] = photoRead.read.mock.calls[0] ?? [];
      expect(sentBase64).toBe(fakeBase64);
      expect(options?.signal).toBeInstanceOf(AbortSignal);
    });

    it("should show the photo, the status and Cancel while it is read", async () => {
      holdPhotoRead();
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(screen.getByRole("img", { name: "Your photo" })).toHaveProp("source", {
        uri: `data:image/jpeg;base64,${fakeBase64}`,
      });
      const status = screen.getByRole("status");
      expect(within(status).getByText("Reading your photo")).toBeOnTheScreen();
      expect(within(status).getByText("This can take up to a minute.")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Cancel" })).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: "Take photo" })).not.toBeOnTheScreen();
    });

    it("should take one photo for two presses in the same moment", async () => {
      holdPhotoRead();
      await renderReadyCamera();
      const shutter = takePhotoButton();

      await act(async () => {
        await fireEvent.press(shutter);
        await fireEvent.press(shutter);
      });

      expect(photoCamera.takePictureAsync).toHaveBeenCalledTimes(1);
    });

    it("should still delete the file when the read throws, and show that it failed", async () => {
      photoRead.read.mockRejectedValue(new Error("synthetic failure"));
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(fileSystem.deletedFiles).toHaveBeenCalledWith(fakePictureUri);
      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.failed.title })).toBeOnTheScreen();
    });

    it("should show failed and read nothing when the camera cannot take the photo", async () => {
      photoCamera.takePictureAsync.mockRejectedValue(new Error("synthetic failure"));
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(photoRead.read).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.failed.title })).toBeOnTheScreen();
    });

    it("should empty the camera's cache folder once before the failed board when the camera throws", async () => {
      photoCamera.takePictureAsync.mockRejectedValue(new Error("synthetic failure"));
      const { user } = await renderReadyCamera();
      fileSystem.listedFolders = [];
      fileSystem.deletedEntries.mockClear();

      await user.press(takePhotoButton());

      expect(fileSystem.listedFolders).toEqual(["file:///cache/Camera"]);
      expect(fileSystem.deletedEntries).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.failed.title })).toBeOnTheScreen();
    });

    it("should show failed, and delete the file, when the camera gave no base64", async () => {
      photoCamera.takePictureAsync.mockResolvedValue(fakePictureWithoutBase64);
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(fileSystem.deletedFiles).toHaveBeenCalledWith(fakePictureUri);
      expect(photoRead.read).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.failed.title })).toBeOnTheScreen();
    });
  });

  describe("nothing of the photo stays on the phone", () => {
    it("should empty the camera's cache folder, and only that folder, when the screen opens", async () => {
      await renderPhotoScreen();

      expect(fileSystem.listedFolders).toEqual(["file:///cache/Camera"]);
      expect(fileSystem.deletedEntries).toHaveBeenCalledTimes(1);
      expect(fileSystem.deletedEntries).toHaveBeenCalledWith(
        "file:///cache/Camera/left-behind.jpg",
      );
    });

    it("should empty it again when the screen closes", async () => {
      const { unmount } = await renderPhotoScreen();
      fileSystem.deletedEntries.mockClear();

      await unmount();

      expect(fileSystem.deletedEntries).toHaveBeenCalledTimes(1);
    });

    it("should not fail when the folder is not there", async () => {
      fileSystem.cameraFolderExists = false;
      await renderPhotoScreen();

      expect(fileSystem.deletedEntries).not.toHaveBeenCalled();
      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
    });

    it("should drop the photo when foods are found, then hand the foods over", async () => {
      photoRead.read.mockResolvedValue({ kind: "foods", items: [noodles] });
      const { user, onFoods } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(onFoods).toHaveBeenCalledWith([noodles]);
      expect(screen.queryByRole("img", { name: "Your photo" })).not.toBeOnTheScreen();
    });

    it("should drop the photo when a result shows", async () => {
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(screen.queryByRole("img", { name: "Your photo" })).not.toBeOnTheScreen();
    });
  });

  describe("Cancel, Back and Close", () => {
    it("should abort the read, drop the photo and show the camera on Cancel", async () => {
      holdPhotoRead();
      const { user, onFoods } = await renderReadyCamera();
      await user.press(takePhotoButton());
      const signal = photoRead.read.mock.calls[0]?.[1]?.signal;
      expect(signal?.aborted).toBe(false);

      await user.press(screen.getByRole("button", { name: "Cancel" }));

      expect(signal?.aborted).toBe(true);
      expect(screen.queryByRole("img", { name: "Your photo" })).not.toBeOnTheScreen();
      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
      expect(onFoods).not.toHaveBeenCalled();
    });

    it("should ignore an outcome that arrives after Cancel", async () => {
      const read = holdPhotoRead();
      const { user, onFoods } = await renderReadyCamera();
      await user.press(takePhotoButton());
      await user.press(screen.getByRole("button", { name: "Cancel" }));

      await act(() => {
        read.settle({ kind: "foods", items: [noodles] });
      });

      expect(onFoods).not.toHaveBeenCalled();
      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
    });

    it("should take another photo after Cancel", async () => {
      holdPhotoRead();
      const { user } = await renderReadyCamera();
      await user.press(takePhotoButton());
      await user.press(screen.getByRole("button", { name: "Cancel" }));
      await makeCameraReady();

      await user.press(takePhotoButton());

      expect(photoCamera.takePictureAsync).toHaveBeenCalledTimes(2);
      expect(photoRead.read).toHaveBeenCalledTimes(2);
    });

    it.each(["Back to search", "Close"])("should abort the read and leave on %s", async (name) => {
      const read = holdPhotoRead();
      const { user, onLeave, onFoods } = await renderReadyCamera();
      await user.press(takePhotoButton());
      const signal = photoRead.read.mock.calls[0]?.[1]?.signal;

      await user.press(screen.getByRole("button", { name }));
      await act(() => {
        read.settle({ kind: "foods", items: [noodles] });
      });

      expect(signal?.aborted).toBe(true);
      expect(onLeave).toHaveBeenCalledTimes(1);
      expect(onFoods).not.toHaveBeenCalled();
    });

    it("should abort the read when the screen goes away", async () => {
      holdPhotoRead();
      const { user, unmount } = await renderReadyCamera();
      await user.press(takePhotoButton());
      const signal = photoRead.read.mock.calls[0]?.[1]?.signal;

      await unmount();

      expect(signal?.aborted).toBe(true);
    });

    it("should read nothing when the screen goes away while the photo is being taken", async () => {
      let finishPicture: () => void = () => undefined;
      photoCamera.takePictureAsync.mockImplementation(
        () =>
          new Promise((resolve) => {
            finishPicture = () => {
              resolve(fakePicture);
            };
          }),
      );
      const { user, unmount } = await renderReadyCamera();
      await user.press(takePhotoButton());
      await unmount();

      await act(() => {
        finishPicture();
      });

      expect(photoRead.read).not.toHaveBeenCalled();
      expect(fileSystem.deletedFiles).toHaveBeenCalledWith(fakePictureUri);
    });
  });

  describe("results", () => {
    const results: [string, PhotoClientOutcome, string][] = [
      ["no_food", { kind: "no_food" }, PHOTO_RESULTS.noFood.title],
      ["unclear", { kind: "unclear" }, PHOTO_RESULTS.unclear.title],
      ["failed", { kind: "failed" }, PHOTO_RESULTS.failed.title],
      ["too_large", { kind: "too_large" }, PHOTO_RESULTS.tooLarge.title],
      ["offline", { kind: "offline" }, PHOTO_RESULTS.offline.title],
      ["refused", { kind: "refused" }, PHOTO_RESULTS.failed.title],
      ["timed_out", { kind: "timed_out" }, PHOTO_RESULTS.failed.title],
      ["not_a_photo", { kind: "not_a_photo" }, PHOTO_RESULTS.failed.title],
      ["photo_off", { kind: "photo_off" }, PHOTO_RESULTS.failed.title],
      ["notice", { kind: "notice", notice: { code: "switched_off" } }, PHOTO_RESULTS.failed.title],
    ];

    it.each(results)("should show the board of %s", async (_kind, outcome, title) => {
      photoRead.read.mockResolvedValue(outcome);
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(screen.getByRole("heading", { name: title })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Try again" })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Search instead" })).toBeOnTheScreen();
      expect(screen.queryByRole("img", { name: "Camera view" })).not.toBeOnTheScreen();
    });

    it("should announce failed as an alert and the other results as a status", async () => {
      photoRead.read.mockResolvedValue({ kind: "failed" });
      const { user } = await renderReadyCamera();
      await user.press(takePhotoButton());
      expect(screen.getByRole("alert")).toBeOnTheScreen();

      await user.press(screen.getByRole("button", { name: "Try again" }));
      await makeCameraReady();
      photoRead.read.mockResolvedValue({ kind: "unclear" });
      await user.press(takePhotoButton());

      expect(screen.getByRole("status")).toBeOnTheScreen();
      expect(screen.queryByRole("alert")).not.toBeOnTheScreen();
    });

    it("should show both lines of the offline board", async () => {
      photoRead.read.mockResolvedValue({ kind: "offline" });
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(screen.getByText(PHOTO_RESULTS.offline.body)).toBeOnTheScreen();
      expect(screen.getByText(PHOTO_RESULTS.offline.hint)).toBeOnTheScreen();
    });

    it("should open the camera for a new photo on Try again", async () => {
      photoRead.read.mockResolvedValue({ kind: "no_food" });
      const { user } = await renderReadyCamera();
      await user.press(takePhotoButton());

      await user.press(screen.getByRole("button", { name: "Try again" }));

      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
      expect(takePhotoButton()).toBeOnTheScreen();
    });

    it("should hand over to the search on Search instead", async () => {
      photoRead.read.mockResolvedValue({ kind: "unclear" });
      const { user, onSearchInstead, onFoods } = await renderReadyCamera();
      await user.press(takePhotoButton());

      await user.press(screen.getByRole("button", { name: "Search instead" }));

      expect(onSearchInstead).toHaveBeenCalledTimes(1);
      expect(onFoods).not.toHaveBeenCalled();
    });

    it("should ask again whether photo logging is on when the server says it is switched off", async () => {
      photoRead.read.mockResolvedValue({ kind: "photo_off" });
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(invalidateQueries).toHaveBeenCalledWith({
        queryKey: keys.assistant.photoFeatures,
      });
    });

    it("should not touch the features for any other failure", async () => {
      photoRead.read.mockResolvedValue({ kind: "refused" });
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(invalidateQueries).not.toHaveBeenCalled();
    });
  });

  describe("offline", () => {
    it("should open on the offline board and never start the camera", async () => {
      onlineManager.setOnline(false);
      await renderPhotoScreen();

      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.offline.title })).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
      expect(screen.queryByRole("img", { name: "Camera view" })).not.toBeOnTheScreen();
    });

    it("should still empty the camera's cache folder when it opens offline", async () => {
      onlineManager.setOnline(false);
      await renderPhotoScreen();

      expect(fileSystem.deletedEntries).toHaveBeenCalledTimes(1);
    });

    it("should stay on the offline board on Try again while there is still no connection", async () => {
      onlineManager.setOnline(false);
      const { user } = await renderPhotoScreen();

      await user.press(screen.getByRole("button", { name: "Try again" }));

      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.offline.title })).toBeOnTheScreen();
      expect(photoCamera.props).toBeUndefined();
    });

    it("should open the camera on Try again once the connection is back", async () => {
      onlineManager.setOnline(false);
      const { user } = await renderPhotoScreen();
      await act(() => {
        onlineManager.setOnline(true);
      });

      await user.press(screen.getByRole("button", { name: "Try again" }));

      expect(screen.getByRole("img", { name: "Camera view" })).toBeOnTheScreen();
    });

    it("should show the offline board before the permission screen", async () => {
      onlineManager.setOnline(false);
      cameraMock.permission = permissions.undetermined;
      await renderPhotoScreen();

      expect(screen.getByRole("heading", { name: PHOTO_RESULTS.offline.title })).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: "Camera access" })).not.toBeOnTheScreen();
    });
  });

  describe("announcing a result", () => {
    let announce: jest.SpyInstance;

    beforeEach(() => {
      announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      announce.mockClear();
    });

    it("should announce the title and the lines on iOS, where nothing else says them", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      photoRead.read.mockResolvedValue({ kind: "offline" });
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(announce).toHaveBeenLastCalledWith(
        `${PHOTO_RESULTS.offline.title}. ${PHOTO_RESULTS.offline.body} ${PHOTO_RESULTS.offline.hint}`,
      );
    });

    it("should announce the reading state once on iOS", async () => {
      jest.replaceProperty(Platform, "OS", "ios");
      holdPhotoRead();
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(`${PHOTO_SCREEN.reading}. ${PHOTO_SCREEN.readingWait}`);
    });

    it("should not announce on Android, where the live region does", async () => {
      jest.replaceProperty(Platform, "OS", "android");
      photoRead.read.mockResolvedValue({ kind: "failed" });
      const { user } = await renderReadyCamera();

      await user.press(takePhotoButton());

      expect(announce).not.toHaveBeenCalled();
    });
  });
});
