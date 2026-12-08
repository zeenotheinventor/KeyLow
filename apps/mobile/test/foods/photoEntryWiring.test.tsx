import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, render, screen, userEvent, within } from "@testing-library/react-native";
import { useState } from "react";
import { AccessibilityInfo, Pressable, TextInput } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { resetApiClientMock } from "./support/apiClientMock";
import { compileFoodSearchStyles } from "./support/foodSearchStyles";
import { photoCamera, resetPhotoCamera } from "./support/photoCameraMock";
import {
  photoEntryGate,
  resetPhotoEntryCamera,
  resetPhotoEntryGate,
} from "./support/photoEntryMocks";
import { resetFileSystem } from "./support/photoFileSystemMock";
import { photoRead, resetPhotoRead } from "./support/photoReadMock";
import { resetSearchApiClientMock } from "./support/searchApiClientMock";
import PhotoRoute from "../../app/foods/photo";
import { FoodSearch } from "../../components/FoodSearch";
import {
  photoMatchedItems,
  photoWithNotFound,
} from "../../components/FoodSearch/PlateSheet/PlateSheetContent/photoStoryItems";
import { ToastProvider } from "../../components/ui";
import {
  photoFirstUseStorageKey,
  requestPlateOpen,
  takePlateOpenRequest,
  takeSearchFocusRequest,
} from "../../lib/photoLog";
import { PlateProvider, usePlate } from "../../lib/plate";
import { ThemeProvider } from "../../lib/theme";
import { oatBarInGrams } from "../plate/support/plateItems";
import { asyncStorageItems, resetAsyncStorageFake } from "../support/asyncStorageFake";
import { cameraMock, permissions, resetCameraMock } from "../support/expoCameraMock";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { expectAccessibleNamesInOrder } from "../support/namesInOrder";
import { registerAppStyles } from "../support/nativeWindStyles";

import type { PhotoReadItem } from "@keylow/core/photoLog";

// Log food and the photo screen over one plate, as the foods sheet has them: what a photo finds goes to the
// plate and Log food opens it, and Search instead puts the cursor in Log food's search field.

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

const queryClient = new QueryClient();
const twoFoodsAndSauce: readonly PhotoReadItem[] = [
  ...photoMatchedItems.slice(0, 2),
  ...photoWithNotFound.slice(3),
];

// Puts a food on the plate the way the search's plus does.
function OatBarOnThePlate() {
  const plate = usePlate();

  return (
    <Pressable
      role="button"
      aria-label="Put the oat bar on the plate"
      onPress={() => {
        plate.add((key) => oatBarInGrams(key));
      }}
    />
  );
}

function LogFoodWithPhotoScreen() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider fixedPreference="dark">
        <ToastProvider>
          <PlateProvider>
            <FoodSearch
              logging={{
                context: { day: "2026-10-15" },
                onOpenRecent: jest.fn(),
                onOpenRecipe: jest.fn(),
                onQuickAdd: jest.fn(),
              }}
              onClose={jest.fn()}
              onCreateFood={jest.fn()}
              onOpenFood={jest.fn()}
              onScanBarcode={jest.fn()}
            />
            <PhotoRoute />
            <OatBarOnThePlate />
          </PlateProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

// A photo started from the launcher: the photo screen fills the plate, asks for it to open if `asksForPlate`, and
// is replaced by Log food, which is only drawn from then on.
function LogFoodDrawnAfterPhoto({ asksForPlate }: { asksForPlate: boolean }) {
  const { addFromPhoto } = usePlate();
  const [isLogFoodDrawn, setIsLogFoodDrawn] = useState(false);

  return (
    <>
      <Pressable
        role="button"
        aria-label="Finish the photo"
        onPress={() => {
          addFromPhoto(photoMatchedItems.slice(0, 1));
          if (asksForPlate) {
            requestPlateOpen();
          }
          setIsLogFoodDrawn(true);
        }}
      />
      {isLogFoodDrawn ? (
        <FoodSearch
          logging={{
            context: { day: "2026-10-15" },
            onOpenRecent: jest.fn(),
            onOpenRecipe: jest.fn(),
            onQuickAdd: jest.fn(),
          }}
          onClose={jest.fn()}
          onCreateFood={jest.fn()}
          onOpenFood={jest.fn()}
          onScanBarcode={jest.fn()}
        />
      ) : null}
    </>
  );
}

function launcherPhotoFinished(asksForPlate: boolean) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider fixedPreference="dark">
        <ToastProvider>
          <PlateProvider>
            <LogFoodDrawnAfterPhoto asksForPlate={asksForPlate} />
          </PlateProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

// Jest's text input already holds a mock for `focus`, which keeps its calls from one test to the next, so they are cleared.
function watchFocus() {
  const focusField = jest.spyOn(TextInput.prototype, "focus");
  focusField.mockClear();

  return focusField;
}

describe("the photo screen wired to Log food", () => {
  let styles: string;

  beforeAll(async () => {
    styles = await compileFoodSearchStyles();
  });

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2026-10-15T11:40:30Z") });
    registerAppStyles(styles);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
    resetRouterMock();
    resetCameraMock();
    resetPhotoCamera();
    resetPhotoEntryCamera();
    resetFileSystem();
    resetPhotoRead();
    resetApiClientMock();
    resetSearchApiClientMock();
    resetPhotoEntryGate();
    resetAsyncStorageFake();
    takeSearchFocusRequest();
    takePlateOpenRequest();
    photoEntryGate.serverSaysOn = true;
    asyncStorageItems.set(photoFirstUseStorageKey, "true");
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });

  it("should open the plate with two Estimate rows and the not found row when a photo finds foods", async () => {
    photoRead.read.mockResolvedValue({ kind: "foods", items: [...twoFoodsAndSauce] });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await render(<LogFoodWithPhotoScreen />);
    await act(() => {
      photoCamera.props?.onCameraReady?.();
    });

    await user.press(screen.getByRole("button", { name: "Take photo" }));

    const plate = within(screen.getByLabelText("Your plate"));
    expect(plate.getAllByText("Estimate")).toHaveLength(2);
    expect(plate.getByText("Not found, so not on your plate")).toBeOnTheScreen();
    expect(plate.getByRole("button", { name: "Search for green sauce" })).toBeOnTheScreen();
    expect(routerMock.back).toHaveBeenCalledTimes(1);
  });

  it("should add a photo's foods after the foods already on the plate", async () => {
    photoRead.read.mockResolvedValue({ kind: "foods", items: photoMatchedItems.slice(0, 1) });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    await render(<LogFoodWithPhotoScreen />);
    await act(() => {
      photoCamera.props?.onCameraReady?.();
    });
    await user.press(screen.getByRole("button", { name: "Put the oat bar on the plate" }));

    await user.press(screen.getByRole("button", { name: "Take photo" }));

    expectAccessibleNamesInOrder(
      within(screen.getByLabelText("Your plate")).getAllByLabelText(/^Amount of /),
      ["Amount of Oat bar, g", "Amount of Test chicken, g, estimate from your photo"],
    );
  });

  it("should put the cursor in the search field when Log food is the screen in front again after Search instead", async () => {
    const focusField = watchFocus();
    cameraMock.permission = permissions.denied;
    routerMock.isFocused = false;
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const view = await render(<LogFoodWithPhotoScreen />);

    await user.press(screen.getByRole("button", { name: "Search instead" }));
    expect(routerMock.back).toHaveBeenCalledTimes(1);
    expect(focusField).not.toHaveBeenCalled();

    routerMock.isFocused = true;
    await view.rerender(<LogFoodWithPhotoScreen />);

    expect(focusField).toHaveBeenCalledTimes(1);
  });

  it("should not move the cursor when Log food comes back without a Search instead", async () => {
    const focusField = watchFocus();
    routerMock.isFocused = false;
    const view = await render(<LogFoodWithPhotoScreen />);

    routerMock.isFocused = true;
    await view.rerender(<LogFoodWithPhotoScreen />);

    expect(focusField).not.toHaveBeenCalled();
  });

  describe("when the photo was started from the launcher and Log food is drawn after it", () => {
    it("should show the plate with the photo's foods as Log food is drawn", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await render(launcherPhotoFinished(true));

      await user.press(screen.getByRole("button", { name: "Finish the photo" }));

      const plate = within(screen.getByLabelText("Your plate"));
      expect(plate.getByText("Estimate")).toBeOnTheScreen();
    });

    it("should not show the plate when the photo screen did not ask for it", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await render(launcherPhotoFinished(false));

      await user.press(screen.getByRole("button", { name: "Finish the photo" }));

      expect(screen.queryByLabelText("Your plate")).toBeNull();
    });
  });
});
