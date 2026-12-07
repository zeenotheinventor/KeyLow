import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, userEvent } from "@testing-library/react-native";

import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { photoRead, resetPhotoRead } from "./support/photoReadMock";
import PhotoRoute from "../../app/foods/photo";
import { PlateProvider } from "../../lib/plate";
import { ThemeProvider } from "../../lib/theme";
import { cameraMock, permissions, resetCameraMock } from "../support/expoCameraMock";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";

import type { ReactNode } from "react";

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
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
// The server says photo logging is on and the notice has been continued past, so these tests are about the
// screen. The route's gate has its own tests in photoEntryRoute.test.tsx.
jest.mock("@keylow/api-client", () => ({
  ...jest.requireActual<{ mockPhotoApiClient: object }>("./support/photoReadMock")
    .mockPhotoApiClient,
  usePhotoLogAvailable: () => true,
  // The plate the route fills reads the terms the account accepted, which these tests are not about.
  useTermsAcceptance: () => ({ data: undefined }),
}));
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve("true"), setItem: () => Promise.resolve() },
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
      <ThemeProvider fixedPreference="dark">
        <PlateProvider>{children}</PlateProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe("photo route", () => {
  beforeEach(() => {
    resetRouterMock();
    resetCameraMock();
    resetPhotoCamera();
    resetFileSystem();
    resetPhotoRead();
  });

  describe("in a build that is not a development build", () => {
    beforeEach(() => {
      Reflect.set(globalThis, "__DEV__", false);
    });

    afterEach(() => {
      Reflect.set(globalThis, "__DEV__", true);
    });

    it("should send the person to Log food and show no photo screen", async () => {
      await render(<PhotoRoute />, { wrapper: Providers });

      expect(routerMock.redirect).toHaveBeenCalledWith("/foods");
      expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    });

    it("should never mount the camera", async () => {
      await render(<PhotoRoute />, { wrapper: Providers });

      expect(photoCamera.props).toBeUndefined();
    });
  });

  it("should go back to Log food on Back to search", async () => {
    const user = userEvent.setup();
    await render(<PhotoRoute />, { wrapper: Providers });

    await user.press(screen.getByRole("button", { name: "Back to search" }));

    expect(routerMock.back).toHaveBeenCalledTimes(1);
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("should go back to Log food on Close", async () => {
    const user = userEvent.setup();
    await render(<PhotoRoute />, { wrapper: Providers });

    await user.press(screen.getByRole("button", { name: "Close" }));

    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it("should open Log food when there is nothing to go back to, as when it is reached by its link", async () => {
    routerMock.canGoBack.mockReturnValue(false);
    const user = userEvent.setup();
    await render(<PhotoRoute />, { wrapper: Providers });

    await user.press(screen.getByRole("button", { name: "Close" }));

    expect(routerMock.replace).toHaveBeenCalledWith("/foods");
    expect(routerMock.back).not.toHaveBeenCalled();
  });

  it("should go back to Log food on Search instead, with nothing sent to the plate", async () => {
    cameraMock.permission = permissions.denied;
    const user = userEvent.setup();
    await render(<PhotoRoute />, { wrapper: Providers });

    await user.press(screen.getByRole("button", { name: "Search instead" }));

    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it("should go back to Log food when the photo finds foods", async () => {
    photoRead.read.mockResolvedValue({
      kind: "foods",
      items: [{ status: "not_found", words: "noodles", grams: 150 }],
    });
    const user = userEvent.setup();
    await render(<PhotoRoute />, { wrapper: Providers });
    await act(() => {
      photoCamera.props?.onCameraReady?.();
    });

    await user.press(screen.getByRole("button", { name: "Take photo" }));

    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });
});
