import { PHOTO_MAX_BASE64_CHARACTERS } from "@keylow/core";
import { PHOTO_RESULTS, PHOTO_SCREEN } from "@keylow/core/copy";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, userEvent, within } from "@testing-library/react-native";

import {
  fakeBase64,
  fakePicture,
  fakePictureUri,
  photoCamera,
  resetPhotoCamera,
} from "./support/photoCameraMock";
import { fileSystem, resetFileSystem } from "./support/photoFileSystemMock";
import { photoRead, resetPhotoRead } from "./support/photoReadMock";
import { photoSkia, resetPhotoSkia, turnedBase64 } from "./support/photoSkiaFake";
import { jpegBase64 } from "./support/uprightFixtures";
import { PhotoCapture } from "../../components/PhotoCapture";
import { ThemeProvider } from "../../lib/theme";
import { resetCameraMock } from "../support/expoCameraMock";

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
jest.mock(
  "@shopify/react-native-skia",
  () => jest.requireActual<{ mockPhotoSkia: unknown }>("./support/photoSkiaFake").mockPhotoSkia,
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
function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider fixedPreference="dark">{children}</ThemeProvider>
    </QueryClientProvider>
  );
}

const sidewaysPhoto = jpegBase64({ width: 40, height: 30, orientation: 6 });

async function renderPhotoScreen() {
  const user = userEvent.setup();
  const view = await render(
    <PhotoCapture onFoods={jest.fn()} onLeave={jest.fn()} onSearchInstead={jest.fn()} />,
    { wrapper: Providers },
  );
  await act(() => {
    photoCamera.props?.onCameraReady?.();
  });
  return { user, ...view };
}

const takePhotoButton = () => screen.getByRole("button", { name: PHOTO_SCREEN.shutterName });
const failedHeading = () => screen.findByRole("heading", { name: PHOTO_RESULTS.failed.title });
// The turn waits a moment for the reading board to paint, so a test waits for the board that ends it.
const noFoodHeading = () => screen.findByRole("heading", { name: PHOTO_RESULTS.noFood.title });

function takeThisPhoto(base64: string) {
  photoCamera.takePictureAsync.mockResolvedValue({ ...fakePicture, base64 });
}

describe("photo screen sends upright pixels", () => {
  beforeEach(() => {
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
    resetPhotoSkia();
    onlineManager.setOnline(true);
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should read the turned photo, once, and not the camera's sideways one", async () => {
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(photoRead.read).toHaveBeenCalledTimes(1);
    expect(photoRead.read.mock.calls[0]?.[0]).toBe(turnedBase64);
    expect(photoSkia.canvasCalls).toEqual(["concat", "drawImageOptions"]);
  });

  it("should send a photo with no Exif as it came, and never touch Skia", async () => {
    const untagged = jpegBase64({ width: 30, height: 40 });
    takeThisPhoto(untagged);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(photoRead.read.mock.calls[0]?.[0]).toBe(untagged);
    expect(photoSkia.decodedBytes).toEqual([]);
  });

  it("should send the camera's own string when it is not a JPEG, as the other photo tests do", async () => {
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(photoRead.read.mock.calls[0]?.[0]).toBe(fakeBase64);
    expect(photoSkia.decodedBytes).toEqual([]);
  });

  it("should show the reading state while the photo is turned", async () => {
    let readingWasShown = false;
    photoSkia.onDecode = () => {
      readingWasShown =
        within(screen.getByRole("status")).queryByText(PHOTO_SCREEN.reading) !== null;
    };
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(readingWasShown).toBe(true);
  });

  it("should show the failed board and read nothing when the turn fails", async () => {
    photoSkia.decodeGivesNothing = true;
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());

    expect(await failedHeading()).toBeOnTheScreen();
    expect(photoRead.read).not.toHaveBeenCalled();
  });

  it("should show the failed board and read nothing when Skia throws", async () => {
    photoSkia.throwsAt = "encode";
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());

    expect(await failedHeading()).toBeOnTheScreen();
    expect(photoRead.read).not.toHaveBeenCalled();
  });

  it("should delete the camera's file whether or not the turn works", async () => {
    photoSkia.decodeGivesNothing = true;
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await failedHeading();

    expect(fileSystem.deletedFiles).toHaveBeenCalledWith(fakePictureUri);
  });

  it("should keep nothing of the photo after the outcome, and let go of what Skia made", async () => {
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(screen.queryByRole("img", { name: "Your photo" })).not.toBeOnTheScreen();
    expect(photoSkia.disposed).toEqual({ data: 1, image: 1, surface: 1, snapshot: 1 });
  });

  it("should read nothing when Cancel is pressed while the photo is being turned", async () => {
    photoSkia.onDecode = () => {
      void fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    };
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

    expect(photoRead.read).not.toHaveBeenCalled();
    expect(takePhotoButton()).toBeOnTheScreen();
  });

  it("should not decode or encode when Cancel is pressed during the wait for the board to paint", async () => {
    takeThisPhoto(sidewaysPhoto);
    await renderPhotoScreen();

    // No user event here, so nothing waits out the paint wait before Cancel.
    await act(async () => {
      await fireEvent.press(takePhotoButton());
    });
    await act(async () => {
      await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

    expect(photoSkia.decodedBytes).toEqual([]);
    expect(photoRead.read).not.toHaveBeenCalled();
    expect(takePhotoButton()).toBeOnTheScreen();
  });

  it("should show the failed board, and a working shutter after Try again, when a dispose throws and the turn fails", async () => {
    photoSkia.disposeThrows = true;
    photoSkia.decodeGivesNothing = true;
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());

    expect(await failedHeading()).toBeOnTheScreen();
    expect(photoRead.read).not.toHaveBeenCalled();

    photoSkia.disposeThrows = false;
    photoSkia.decodeGivesNothing = false;
    await user.press(screen.getByRole("button", { name: "Try again" }));
    await act(() => {
      photoCamera.props?.onCameraReady?.();
    });
    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(photoRead.read).toHaveBeenCalledTimes(1);
  });

  it("should hand a turned photo longer than the server accepts to read unchanged", async () => {
    const oversize = "A".repeat(PHOTO_MAX_BASE64_CHARACTERS + 4);
    photoSkia.encoded = oversize;
    takeThisPhoto(sidewaysPhoto);
    const { user } = await renderPhotoScreen();

    await user.press(takePhotoButton());
    await noFoodHeading();

    expect(photoRead.read.mock.calls[0]?.[0]).toBe(oversize);
  });
});
