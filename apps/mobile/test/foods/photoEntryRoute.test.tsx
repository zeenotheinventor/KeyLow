import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react-native";

import { resetApiClientMock } from "./support/apiClientMock";
import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import {
  photoEntryCamera,
  photoEntryGate,
  resetPhotoEntryCamera,
  resetPhotoEntryGate,
} from "./support/photoEntryMocks";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { resetPhotoRead } from "./support/photoReadMock";
import PhotoRoute from "../../app/foods/photo";
import { photoFirstUseStorageKey } from "../../lib/photoLog";
import { PlateProvider } from "../../lib/plate";
import { ThemeProvider } from "../../lib/theme";
import {
  asyncStorageFake,
  asyncStorageItems,
  resetAsyncStorageFake,
} from "../support/asyncStorageFake";
import { resetCameraMock } from "../support/expoCameraMock";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";

import type { ReactNode } from "react";

// `/foods/photo` can be opened by its link, so the route holds the same gate as the button: the server's answer
// with the build's flag or a development build, and the first use notice continued past.

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "expo-camera",
  () =>
    jest.requireActual<{ mockPhotoEntryExpoCamera: unknown }>("./support/photoEntryMocks")
      .mockPhotoEntryExpoCamera,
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
    jest.requireActual<{ mockPhotoEntryApiClient: unknown }>("./support/photoEntryMocks")
      .mockPhotoEntryApiClient,
);
jest.mock(
  "expo-constants",
  () =>
    jest.requireActual<{ mockPhotoEntryConstants: unknown }>("./support/photoEntryMocks")
      .mockPhotoEntryConstants,
);
jest.mock(
  "@react-native-async-storage/async-storage",
  () =>
    jest.requireActual<typeof import("../support/asyncStorageFake")>("../support/asyncStorageFake")
      .asyncStorageFake,
);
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
      <ThemeProvider fixedPreference="dark">
        <PlateProvider>{children}</PlateProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function expectNoPhotoScreen() {
  expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
  expect(photoCamera.props).toBeUndefined();
  expect(photoEntryCamera.permissionHookCalls).toBe(0);
}

describe("the photo route's gate", () => {
  beforeEach(() => {
    resetRouterMock();
    resetCameraMock();
    resetPhotoCamera();
    resetPhotoEntryCamera();
    resetFileSystem();
    resetPhotoRead();
    resetApiClientMock();
    resetPhotoEntryGate();
    resetAsyncStorageFake();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    Reflect.set(globalThis, "__DEV__", true);
  });

  it("should redirect to Log food and never reach the camera when the server says off, even with the notice continued past", async () => {
    photoEntryGate.buildCarriesCapture = true;
    asyncStorageItems.set(photoFirstUseStorageKey, "true");

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(routerMock.redirect).toHaveBeenCalledWith("/foods");
    expectNoPhotoScreen();
  });

  it("should redirect to Log food and never reach the camera in a build that carries no flag and is not a development build", async () => {
    photoEntryGate.serverSaysOn = true;
    Reflect.set(globalThis, "__DEV__", false);
    asyncStorageItems.set(photoFirstUseStorageKey, "true");

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(routerMock.redirect).toHaveBeenCalledWith("/foods");
    expectNoPhotoScreen();
  });

  it("should redirect to Log food and never reach the camera when the notice has not been continued past", async () => {
    photoEntryGate.serverSaysOn = true;

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(routerMock.redirect).toHaveBeenCalledWith("/foods");
    expectNoPhotoScreen();
  });

  it("should redirect to Log food when the mark cannot be read, as the notice shows again", async () => {
    photoEntryGate.serverSaysOn = true;
    jest.spyOn(asyncStorageFake.default, "getItem").mockRejectedValue(new Error("unreadable"));

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(routerMock.redirect).toHaveBeenCalledWith("/foods");
    expectNoPhotoScreen();
  });

  it("should show nothing of the camera, and not redirect yet, while the mark is being read", async () => {
    photoEntryGate.serverSaysOn = true;
    jest
      .spyOn(asyncStorageFake.default, "getItem")
      .mockReturnValue(new Promise<string | null>(() => undefined));

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(routerMock.redirect).not.toHaveBeenCalled();
    expectNoPhotoScreen();
  });

  it("should show the photo screen when the server says on, with the flag, and the notice has been continued past", async () => {
    photoEntryGate.serverSaysOn = true;
    photoEntryGate.buildCarriesCapture = true;
    Reflect.set(globalThis, "__DEV__", false);
    asyncStorageItems.set(photoFirstUseStorageKey, "true");

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(screen.getByRole("button", { name: "Close" })).toBeOnTheScreen();
    expect(routerMock.redirect).not.toHaveBeenCalled();
  });

  it("should show the photo screen in a development build when the server says on, whatever the build carries", async () => {
    photoEntryGate.serverSaysOn = true;
    asyncStorageItems.set(photoFirstUseStorageKey, "true");

    await render(<PhotoRoute />, { wrapper: Providers });

    expect(screen.getByRole("button", { name: "Close" })).toBeOnTheScreen();
    expect(photoEntryCamera.permissionHookCalls).toBeGreaterThan(0);
  });
});
