import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, Pressable } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { resetApiClientMock } from "./support/apiClientMock";
import { compileFoodSearchStyles } from "./support/foodSearchStyles";
import { photoEntryGate, resetPhotoEntryGate } from "./support/photoEntryMocks";
import { resetSearchApiClientMock } from "./support/searchApiClientMock";
import { FoodSearch } from "../../components/FoodSearch";
import { ToastProvider } from "../../components/ui";
import { photoFirstUseStorageKey } from "../../lib/photoLog";
import { PlateProvider, usePlate } from "../../lib/plate";
import { ThemeProvider } from "../../lib/theme";
import { oatBarInGrams } from "../plate/support/plateItems";
import {
  asyncStorageFake,
  asyncStorageItems,
  resetAsyncStorageFake,
} from "../support/asyncStorageFake";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { expectAccessibleNamesInOrder } from "../support/namesInOrder";
import { registerAppStyles } from "../support/nativeWindStyles";

import type { FoodSearchProps } from "../../components/FoodSearch";

// The camera button in Log food and the first use notice behind its first press.

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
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
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@gorhom/bottom-sheet", () =>
  jest
    .requireActual<{ mockBottomSheet: () => unknown }>("../support/sheetScrollViewMock")
    .mockBottomSheet(),
);

setUpTests();

const cameraButton = "Take a photo of your food";
const scanButton = "Scan barcode";
const noticeHeading = "Where your photo goes";

const logging: NonNullable<FoodSearchProps["logging"]> = {
  context: { day: "2026-10-15" },
  onOpenRecent: jest.fn(),
  onOpenRecipe: jest.fn(),
  onQuickAdd: jest.fn(),
};

// Puts a food on the plate the way the search's plus does.
function PlusControl() {
  const plate = usePlate();

  return (
    <Pressable
      role="button"
      aria-label="Plus"
      onPress={() => {
        plate.add((key) => oatBarInGrams(key));
      }}
    />
  );
}

type SearchKind = "log" | "plain" | "ingredient";

function search(kind: SearchKind) {
  const shared = {
    onClose: jest.fn(),
    onOpenFood: jest.fn(),
    onScanBarcode: jest.fn(),
  };

  return (
    <ThemeProvider fixedPreference="dark">
      <ToastProvider>
        <PlateProvider>
          <PlusControl />
          {kind === "ingredient" ? (
            <FoodSearch {...shared} ingredient={{ onOpenRecent: jest.fn() }} />
          ) : (
            <FoodSearch
              {...shared}
              logging={kind === "log" ? logging : undefined}
              onCreateFood={jest.fn()}
            />
          )}
        </PlateProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

async function renderSearch(kind: SearchKind = "log") {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  await render(search(kind));

  return user;
}

async function advance(milliseconds: number) {
  await act(() => {
    jest.advanceTimersByTime(milliseconds);
  });
}

describe("the way in to photo logging", () => {
  let styles: string;

  beforeAll(async () => {
    styles = await compileFoodSearchStyles();
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-10-15T11:40:30Z") });
    registerAppStyles(styles);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    resetRouterMock();
    resetApiClientMock();
    resetSearchApiClientMock();
    resetPhotoEntryGate();
    resetAsyncStorageFake();
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    Reflect.set(globalThis, "__DEV__", true);
    await act(() => {
      onlineManager.setOnline(true);
    });
  });

  describe("the camera button", () => {
    it("should not be there when the server says photo logging is off", async () => {
      photoEntryGate.buildCarriesCapture = true;

      await renderSearch();

      expect(screen.queryByRole("button", { name: cameraButton })).not.toBeOnTheScreen();
      expect(screen.getByRole("button", { name: scanButton })).toBeOnTheScreen();
    });

    it("should not be there in a build that does not carry the camera and is not a development build", async () => {
      photoEntryGate.serverSaysOn = true;
      Reflect.set(globalThis, "__DEV__", false);

      await renderSearch();

      expect(screen.queryByRole("button", { name: cameraButton })).not.toBeOnTheScreen();
    });

    it("should be there in a build that carries the camera when the server says on", async () => {
      photoEntryGate.serverSaysOn = true;
      photoEntryGate.buildCarriesCapture = true;
      Reflect.set(globalThis, "__DEV__", false);

      await renderSearch();

      expect(screen.getByRole("button", { name: cameraButton })).toBeOnTheScreen();
    });

    it("should be there in a development build when the server says on, whatever the build carries", async () => {
      photoEntryGate.serverSaysOn = true;

      await renderSearch();

      expect(screen.getByRole("button", { name: cameraButton })).toBeOnTheScreen();
    });

    it("should come before Scan barcode in reading order", async () => {
      photoEntryGate.serverSaysOn = true;

      await renderSearch();

      expectAccessibleNamesInOrder(
        screen.getAllByRole("button", { name: new RegExp(`${cameraButton}|${scanButton}`) }),
        [cameraButton, scanButton],
      );
    });

    it("should not be in an ingredient search", async () => {
      photoEntryGate.serverSaysOn = true;

      await renderSearch("ingredient");

      expect(screen.queryByRole("button", { name: cameraButton })).not.toBeOnTheScreen();
      expect(screen.getByRole("button", { name: scanButton })).toBeOnTheScreen();
    });

    it("should not be in a search that is not Log food", async () => {
      photoEntryGate.serverSaysOn = true;

      await renderSearch("plain");

      expect(screen.queryByRole("button", { name: cameraButton })).not.toBeOnTheScreen();
    });

    it("should stay beside Log foods, with Scan barcode, when there are foods on the plate", async () => {
      photoEntryGate.serverSaysOn = true;
      const user = await renderSearch();

      await user.press(screen.getByRole("button", { name: "Plus" }));

      expect(screen.getByRole("button", { name: cameraButton })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: scanButton })).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: /^Log food/ })).toBeOnTheScreen();
    });
  });

  describe("the first press", () => {
    beforeEach(() => {
      photoEntryGate.serverSaysOn = true;
    });

    it("should open the notice and go nowhere", async () => {
      const user = await renderSearch();

      await user.press(screen.getByRole("button", { name: cameraButton }));

      expect(await screen.findByRole("heading", { name: noticeHeading })).toBeOnTheScreen();
      expect(
        screen.getByText("Keep faces and anything private out of the shot."),
      ).toBeOnTheScreen();
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("should show the notice again when the mark cannot be read", async () => {
      jest.spyOn(asyncStorageFake.default, "getItem").mockRejectedValue(new Error("unreadable"));
      const user = await renderSearch();

      await user.press(screen.getByRole("button", { name: cameraButton }));

      expect(await screen.findByRole("heading", { name: noticeHeading })).toBeOnTheScreen();
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("should store nothing and open the notice again on the next press after Not now", async () => {
      const user = await renderSearch();
      await user.press(screen.getByRole("button", { name: cameraButton }));
      await user.press(await screen.findByRole("button", { name: "Not now" }));
      await advance(1000);

      expect(screen.queryByRole("heading", { name: noticeHeading })).not.toBeOnTheScreen();
      expect(asyncStorageItems.has(photoFirstUseStorageKey)).toBe(false);

      await user.press(screen.getByRole("button", { name: cameraButton }));

      expect(await screen.findByRole("heading", { name: noticeHeading })).toBeOnTheScreen();
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("should close the sheet and store nothing when it is dismissed by a swipe, a tap on the dim or back", async () => {
      const user = await renderSearch();
      await user.press(screen.getByRole("button", { name: cameraButton }));
      await screen.findByRole("heading", { name: noticeHeading });

      await fireEvent(screen.getByLabelText(noticeHeading), "accessibilityEscape");
      await advance(1000);

      expect(screen.queryByRole("heading", { name: noticeHeading })).not.toBeOnTheScreen();
      expect(asyncStorageItems.has(photoFirstUseStorageKey)).toBe(false);
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("should store the mark and open the photo screen on Continue", async () => {
      const user = await renderSearch();
      await user.press(screen.getByRole("button", { name: cameraButton }));

      await user.press(await screen.findByRole("button", { name: "Continue" }));

      expect(asyncStorageItems.get(photoFirstUseStorageKey)).toBe("true");
      expect(routerMock.push).toHaveBeenCalledTimes(1);
      expect(routerMock.push).toHaveBeenCalledWith("/foods/photo");
    });
  });

  describe("after the notice has been continued past", () => {
    it("should open the photo screen directly, with no notice", async () => {
      photoEntryGate.serverSaysOn = true;
      asyncStorageItems.set(photoFirstUseStorageKey, "true");
      const user = await renderSearch();

      await user.press(screen.getByRole("button", { name: cameraButton }));

      expect(routerMock.push).toHaveBeenCalledWith("/foods/photo");
      expect(screen.queryByRole("heading", { name: noticeHeading })).not.toBeOnTheScreen();
    });

    it("should open the photo screen directly on the next press after Continue", async () => {
      photoEntryGate.serverSaysOn = true;
      const user = await renderSearch();
      await user.press(screen.getByRole("button", { name: cameraButton }));
      await user.press(await screen.findByRole("button", { name: "Continue" }));
      await advance(1000);
      routerMock.push.mockClear();

      await user.press(screen.getByRole("button", { name: cameraButton }));

      expect(routerMock.push).toHaveBeenCalledWith("/foods/photo");
      expect(screen.queryByRole("heading", { name: noticeHeading })).not.toBeOnTheScreen();
    });
  });
});
