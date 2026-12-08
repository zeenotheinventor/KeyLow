import { onlineManager } from "@tanstack/react-query";
import { act, render, screen, userEvent } from "@testing-library/react-native";
import { ExpoRoot, Slot, useLocalSearchParams } from "expo-router";
import { getMockContext } from "expo-router/testing-library";
import { useEffect } from "react";
import { Text } from "react-native";

import TabsLayout from "../app/(tabs)/_layout";
import { photoFirstUseStorageKey } from "../lib/photoLog";
import { ThemeProvider } from "../lib/theme";
import { setViewedDay } from "../lib/viewedDay";
import { mockUseProfileTimeZone, resetApiClientMock } from "./foods/support/apiClientMock";
import { asyncStorageItems, resetAsyncStorageFake } from "./support/asyncStorageFake";
import { compileKitStyles } from "./support/kitStyles";
import { expectAccessibleNamesInOrder } from "./support/namesInOrder";
import { registerAppStyles } from "./support/nativeWindStyles";
import { installVirtualClock } from "./support/virtualClock";

// The camera control in the launcher above the tab bar: when it is there, and what pressing it does.

jest.mock(
  "@react-native-async-storage/async-storage",
  () =>
    jest.requireActual<typeof import("./support/asyncStorageFake")>("./support/asyncStorageFake")
      .asyncStorageFake,
);
// The profile's time zone, which says which day today is, and the server's answer on photo logging.
let mockServerSaysPhotoLoggingIsOn = false;
jest.mock("@keylow/api-client", () => ({
  ...jest.requireActual<{ mockApiClient: object }>("./foods/support/apiClientMock").mockApiClient,
  usePhotoLogAvailable: () => mockServerSaysPhotoLoggingIsOn,
}));
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
// Rendering through the router mocks the animation library, which the real sheet cannot run under, so the
// sheet is a plain view here. How it slides and dims is the kit's own tests'.
jest.mock("@gorhom/bottom-sheet", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual<typeof import("react")>("react");
  const { ScrollView, TextInput, View } =
    jest.requireActual<typeof import("react-native")>("react-native");

  return {
    __esModule: true,
    default: forwardRef(function PlainSheet(
      { children }: { children?: import("react").ReactNode },
      ref: import("react").Ref<{ close: () => void; snapToIndex: () => void }>,
    ) {
      useImperativeHandle(ref, () => ({ close: () => undefined, snapToIndex: () => undefined }));

      return <View>{children}</View>;
    }),
    BottomSheetView: View,
    BottomSheetScrollView: ScrollView,
    BottomSheetTextInput: TextInput,
    BottomSheetBackdrop: View,
  };
});

function Providers() {
  return (
    <ThemeProvider fixedPreference="dark">
      <Slot />
    </ThemeProvider>
  );
}

// The diary tells the tab bar which day it shows, as the real one does once it knows its zone.
function DiaryStandIn() {
  useEffect(() => {
    setViewedDay("2026-10-14");

    return () => {
      setViewedDay(null);
    };
  }, []);

  return <Text role="heading">Diary</Text>;
}

function PhotoStandIn() {
  const { day } = useLocalSearchParams<{ day?: string }>();

  return <Text>{`Photo screen day=${day ?? "none"}`}</Text>;
}

const standIn = (text: string) =>
  function StandIn() {
    return <Text role="heading">{text}</Text>;
  };

const routes = {
  _layout: Providers,
  "(tabs)/_layout": TabsLayout,
  "(tabs)/dashboard": standIn("Dashboard screen"),
  "(tabs)/diary": DiaryStandIn,
  "(tabs)/train": standIn("Train screen"),
  "(tabs)/more": standIn("More screen"),
  "foods/photo": PhotoStandIn,
};

async function renderApp(location: string) {
  await render(<ExpoRoot context={getMockContext(routes)} location={location} />);
}

// 12:40 on Thursday 15 October 2026 in London.
const NOW = new Date("2026-10-15T11:40:30Z");

const cameraName = "Take a photo of your food";
const camera = () => screen.getByRole("button", { name: cameraName });
const noticeHeading = "Where your photo goes";

describe("the camera control in the launcher", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles();
  });

  beforeEach(() => {
    installVirtualClock({ now: NOW });
    registerAppStyles(kitStyles);
    resetApiClientMock();
    resetAsyncStorageFake();
    mockServerSaysPhotoLoggingIsOn = true;
    mockUseProfileTimeZone.mockImplementation(() => ({
      data: "Europe/London",
      isPending: false,
      isError: false,
    }));
  });

  afterEach(async () => {
    await act(() => {
      onlineManager.setOnline(true);
    });
    jest.useRealTimers();
  });

  describe("whether it is there", () => {
    it.each(["dashboard", "diary"])(
      "should not be on the %s when the server says photo logging is off",
      async (tab) => {
        mockServerSaysPhotoLoggingIsOn = false;
        await renderApp(`/${tab}`);

        expect(await screen.findByRole("button", { name: "Scan barcode" })).toBeOnTheScreen();
        expect(screen.queryByRole("button", { name: cameraName })).toBeNull();
      },
    );

    it.each([
      ["dashboard", "Dashboard screen"],
      ["diary", "Diary"],
    ])("should be on the %s, before the barcode control", async (tab, heading) => {
      await renderApp(`/${tab}`);
      await screen.findByRole("heading", { name: heading });

      expectAccessibleNamesInOrder(
        screen.getAllByRole("button", { name: new RegExp(`^(${cameraName}|Scan barcode)$`) }),
        [cameraName, "Scan barcode"],
      );
    });

    it.each([
      ["train", "Train screen"],
      ["more", "More screen"],
    ])("should not be on %s, which has no launcher", async (tab, heading) => {
      await renderApp(`/${tab}`);
      await screen.findByRole("heading", { name: heading });

      expect(screen.queryByRole("button", { name: cameraName })).toBeNull();
    });
  });

  describe("the first press on this phone", () => {
    it("should open the notice over the tab and go nowhere", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await screen.findByRole("heading", { name: "Dashboard screen" });

      await user.press(camera());

      expect(await screen.findByRole("heading", { name: noticeHeading })).toBeOnTheScreen();
      expect(screen.queryByText(/^Photo screen/)).toBeNull();
    });

    it("should store the mark and open the photo screen for today on Continue", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await user.press(await screen.findByRole("button", { name: cameraName }));

      await user.press(await screen.findByRole("button", { name: "Continue" }));

      expect(asyncStorageItems.get(photoFirstUseStorageKey)).toBe("true");
      expect(await screen.findByText("Photo screen day=2026-10-15")).toBeOnTheScreen();
    });

    it("should carry the day on view in the Diary through the notice to the photo screen", async () => {
      const user = userEvent.setup();
      await renderApp("/diary");
      await user.press(await screen.findByRole("button", { name: cameraName }));
      await screen.findByRole("heading", { name: noticeHeading });

      await user.press(await screen.findByRole("button", { name: "Continue" }));

      expect(await screen.findByText("Photo screen day=2026-10-14")).toBeOnTheScreen();
    });

    it("should leave the person on the tab, with no mark, on Not now, and ask again at the next press", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await user.press(await screen.findByRole("button", { name: cameraName }));

      await user.press(await screen.findByRole("button", { name: "Not now" }));
      await act(() => jest.advanceTimersByTimeAsync(1000));

      expect(screen.queryByRole("heading", { name: noticeHeading })).toBeNull();
      expect(screen.getByRole("heading", { name: "Dashboard screen" })).toBeOnTheScreen();
      expect(asyncStorageItems.has(photoFirstUseStorageKey)).toBe(false);

      await user.press(camera());

      expect(await screen.findByRole("heading", { name: noticeHeading })).toBeOnTheScreen();
    });
  });

  describe("once the notice has been continued past", () => {
    beforeEach(() => {
      asyncStorageItems.set(photoFirstUseStorageKey, "true");
    });

    it("should open the photo screen for today from the Dashboard, with no notice", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");

      await user.press(await screen.findByRole("button", { name: cameraName }));

      expect(await screen.findByText("Photo screen day=2026-10-15")).toBeOnTheScreen();
      expect(screen.queryByRole("heading", { name: noticeHeading })).toBeNull();
    });

    it("should open the photo screen for the day on view from the Diary", async () => {
      const user = userEvent.setup();
      await renderApp("/diary");

      await user.press(await screen.findByRole("button", { name: cameraName }));

      expect(await screen.findByText("Photo screen day=2026-10-14")).toBeOnTheScreen();
    });

    it("should read the clock at the press, so a tab left open across midnight is not stale", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await screen.findByRole("heading", { name: "Dashboard screen" });

      jest.setSystemTime(new Date("2026-10-16T00:30:00Z"));
      await user.press(camera());

      expect(await screen.findByText("Photo screen day=2026-10-16")).toBeOnTheScreen();
    });
  });

  describe("when the launcher is disabled", () => {
    beforeEach(() => {
      asyncStorageItems.set(photoFirstUseStorageKey, "true");
    });

    it("should be disabled and open nothing while offline", async () => {
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await screen.findByRole("heading", { name: "Dashboard screen" });
      await act(() => {
        onlineManager.setOnline(false);
      });

      await user.press(camera());

      expect(camera()).toBeDisabled();
      expect(screen.queryByText(/^Photo screen/)).toBeNull();
      expect(screen.queryByRole("heading", { name: noticeHeading })).toBeNull();
    });

    it("should be disabled and open nothing until the profile's time zone is known", async () => {
      mockUseProfileTimeZone.mockImplementation(() => ({
        data: undefined,
        isPending: true,
        isError: false,
      }));
      const user = userEvent.setup();
      await renderApp("/dashboard");
      await screen.findByRole("heading", { name: "Dashboard screen" });

      await user.press(camera());

      expect(camera()).toBeDisabled();
      expect(screen.queryByText(/^Photo screen/)).toBeNull();
    });
  });
});
