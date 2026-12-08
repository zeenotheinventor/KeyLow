import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";

import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { photoRead, resetPhotoRead } from "./support/photoReadMock";
import PhotoRoute from "../../app/foods/photo";
import { photoMatchedItems } from "../../components/FoodSearch/PlateSheet/PlateSheetContent/photoStoryItems";
import { takePlateOpenRequest, takeSearchFocusRequest } from "../../lib/photoLog";
import { PlateProvider, usePlate } from "../../lib/plate";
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

// What is on the plate, which a photo's foods are put on.
function PlateCount() {
  const { count } = usePlate();

  return <Text>{`Foods on the plate: ${count}`}</Text>;
}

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

  // The launcher's camera control pushes the photo screen with the day to log to and no Log food under it, so
  // each ending lands somewhere the person expects: Log food for that day, or the tab they started from.
  describe("when it was started from the launcher, with a day", () => {
    const logFoodForTheDay = "/foods?day=2026-10-14";

    beforeEach(() => {
      routerMock.searchParams = { day: "2026-10-14" };
      takePlateOpenRequest();
      takeSearchFocusRequest();
    });

    it("should leave Log food for that day with the photo's foods on the plate, and ask for the plate to open", async () => {
      photoRead.read.mockResolvedValue({ kind: "foods", items: photoMatchedItems.slice(0, 1) });
      const user = userEvent.setup();
      await render(
        <>
          <PhotoRoute />
          <PlateCount />
        </>,
        { wrapper: Providers },
      );
      await act(() => {
        photoCamera.props?.onCameraReady?.();
      });

      await user.press(screen.getByRole("button", { name: "Take photo" }));

      expect(screen.getByText("Foods on the plate: 1")).toBeOnTheScreen();
      expect(routerMock.replace).toHaveBeenCalledWith(logFoodForTheDay);
      expect(takePlateOpenRequest()).toBe(true);
      expect(routerMock.back).not.toHaveBeenCalled();
    });

    it("should open Log food for that day with the cursor in its search field on Search instead", async () => {
      cameraMock.permission = permissions.denied;
      const user = userEvent.setup();
      await render(<PhotoRoute />, { wrapper: Providers });

      await user.press(screen.getByRole("button", { name: "Search instead" }));

      expect(routerMock.replace).toHaveBeenCalledWith(logFoodForTheDay);
      expect(takeSearchFocusRequest()).toBe(true);
      expect(takePlateOpenRequest()).toBe(false);
      expect(routerMock.back).not.toHaveBeenCalled();
    });

    it.each(["Close", "Back to search"])(
      "should close the sheet and leave the person on the tab on %s",
      async (name) => {
        const user = userEvent.setup();
        await render(<PhotoRoute />, { wrapper: Providers });

        await user.press(screen.getByRole("button", { name }));

        expect(routerMock.parentGoBack).toHaveBeenCalledTimes(1);
        expect(routerMock.back).not.toHaveBeenCalled();
        expect(routerMock.replace).not.toHaveBeenCalled();
      },
    );

    it("should not ask for the plate to open or the cursor to move when it is left", async () => {
      const user = userEvent.setup();
      await render(<PhotoRoute />, { wrapper: Providers });

      await user.press(screen.getByRole("button", { name: "Close" }));

      expect(takePlateOpenRequest()).toBe(false);
      expect(takeSearchFocusRequest()).toBe(false);
    });

    describe("in a build that is not a development build", () => {
      beforeEach(() => {
        Reflect.set(globalThis, "__DEV__", false);
      });

      afterEach(() => {
        Reflect.set(globalThis, "__DEV__", true);
      });

      it("should keep the day when the gate sends the link to Log food", async () => {
        await render(<PhotoRoute />, { wrapper: Providers });

        expect(routerMock.redirect).toHaveBeenCalledWith(logFoodForTheDay);
        expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
      });
    });
  });
});
