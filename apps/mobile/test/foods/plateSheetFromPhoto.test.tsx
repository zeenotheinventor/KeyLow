import { onlineManager } from "@tanstack/react-query";
import { act, fireEvent, render, screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo, BackHandler, Pressable, Text } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { resetApiClientMock } from "./support/apiClientMock";
import { compileFoodSearchStyles } from "./support/foodSearchStyles";
import {
  mockLogEntries,
  mockUseFoodSearch,
  resetSearchApiClientMock,
} from "./support/searchApiClientMock";
import { FoodSearch } from "../../components/FoodSearch";
import {
  NOT_FOUND_WORDS,
  photoAllNotFound,
  photoMatchedItems,
  photoWithNotFound,
} from "../../components/FoodSearch/PlateSheet/PlateSheetContent/photoStoryItems";
import { ToastProvider } from "../../components/ui";
import { PlateProvider, usePlate } from "../../lib/plate";
import { ThemeProvider } from "../../lib/theme";
import { oatBarInGrams } from "../plate/support/plateItems";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";
import { registerAppStyles } from "../support/nativeWindStyles";

import type { PhotoReadItem } from "@keylow/core/photoLog";
import type { ReactNode } from "react";

// The plate after a photo: the line, the Estimate badges and the not found rows in the sheet, and the sheet
// opening by itself when a photo fills the plate. The shipped plate keeps its own tests in plateSheet.test.tsx.

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "@keylow/api-client",
  () =>
    jest.requireActual<{ mockSearchApiClient: unknown }>("./support/searchApiClientMock")
      .mockSearchApiClient,
);
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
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

const yourPlate = "Your plate";
const estimateLine = "Amounts are estimates from your photo. Check each one before you log.";
const riceAmount = "Amount of Test rice, g, estimate from your photo";
const riceAmountChanged = "Amount of Test rice, g";
const chickenAmount = "Amount of Test chicken, g, estimate from your photo";
const searchForGreenSauce = "Search for green sauce";
const oneFoodAndSauce: readonly PhotoReadItem[] = [
  ...photoMatchedItems.slice(0, 1),
  ...photoWithNotFound.slice(3),
];
const twoFoodsAndSauce: readonly PhotoReadItem[] = [
  ...photoMatchedItems.slice(0, 2),
  ...photoWithNotFound.slice(3),
];

// Stands in for the photo screen: it fills the plate through the plate's one way in, and shows what the plate holds.
function PhotoControls({ photo }: { photo: readonly PhotoReadItem[] }) {
  const plate = usePlate();

  return (
    <>
      <Pressable
        role="button"
        aria-label="Fill the plate from a photo"
        onPress={() => {
          plate.addFromPhoto(photo);
        }}
      >
        <Text>Fill the plate from a photo</Text>
      </Pressable>
      <Text>{`Not found held: ${plate.notFound.length}`}</Text>
      <Text>{`Foods held: ${plate.count}`}</Text>
    </>
  );
}

function SearchWithPhoto({
  photo,
  isSearchShown = true,
  children,
}: {
  photo: readonly PhotoReadItem[];
  isSearchShown?: boolean;
  children?: ReactNode;
}) {
  return (
    <ThemeProvider fixedPreference="dark">
      <ToastProvider>
        <PlateProvider>
          {children}
          {isSearchShown ? (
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
          <PhotoControls photo={photo} />
        </PlateProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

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

async function renderSearch(photo: readonly PhotoReadItem[]) {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const view = await render(<SearchWithPhoto photo={photo} />);

  return { user, view };
}

async function fillFromPhoto(user: ReturnType<typeof userEvent.setup>) {
  await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));

  return within(screen.getByLabelText(yourPlate));
}

async function advance(milliseconds: number) {
  await act(() => {
    jest.advanceTimersByTime(milliseconds);
  });
}

const watchBackButton = () => jest.spyOn(BackHandler, "addEventListener");

// The Android back button, as the sheet's own listener takes it. The spy is made before the sheet opens.
async function pressBack(addListener: ReturnType<typeof watchBackButton>) {
  await act(() => {
    addListener.mock.calls.at(-1)?.[1]?.({ type: "hardwareBackPress", timeStamp: 0 });
  });
  await advance(1000);
}

describe("the plate after a photo", () => {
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
    onlineManager.setOnline(true);
  });

  afterEach(async () => {
    jest.useRealTimers();
    jest.restoreAllMocks();
    await act(() => {
      onlineManager.setOnline(true);
    });
  });

  describe("opening", () => {
    it("should open the plate when a photo fills it, with the heading, the count and the line", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);

      const sheet = await fillFromPhoto(user);

      expect(sheet.getByRole("heading", { name: yourPlate })).toBeOnTheScreen();
      expect(sheet.getByText("2 foods")).toBeOnTheScreen();
      expect(sheet.getByText(estimateLine)).toBeOnTheScreen();
    });

    it("should not open the plate when nothing has been added from a photo", async () => {
      await renderSearch(twoFoodsAndSauce);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });

    it("should not open the plate, or clear the search, when a photo gives nothing to add", async () => {
      const { user } = await renderSearch([]);
      await fireEvent.changeText(screen.getByLabelText("Search foods"), "oat");

      await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
      expect(screen.getByLabelText("Search foods")).toHaveDisplayValue("oat");
    });

    it("should not open the plate on a first render, even when a photo filled it before the search was drawn", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      const view = await render(<SearchWithPhoto isSearchShown={false} photo={twoFoodsAndSauce} />);
      await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));

      await view.rerender(<SearchWithPhoto photo={twoFoodsAndSauce} />);

      expect(screen.getByRole("button", { name: "Your plate, 2 foods" })).toBeOnTheScreen();
      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });

    it("should wait for the search to be the screen in front, and open the plate when it is", async () => {
      const { user, view } = await renderSearch(twoFoodsAndSauce);
      routerMock.isFocused = false;
      await view.rerender(<SearchWithPhoto photo={twoFoodsAndSauce} />);

      await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));
      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();

      routerMock.isFocused = true;
      await view.rerender(<SearchWithPhoto photo={twoFoodsAndSauce} />);

      expect(screen.getByLabelText(yourPlate)).toBeOnTheScreen();
    });

    it("should open the plate only once for one photo, and not again when the person comes back to the search", async () => {
      const { user, view } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);
      await user.press(sheet.getByRole("button", { name: "Dismiss green sauce" }));
      await fireEvent(screen.getByLabelText(yourPlate), "accessibilityEscape");
      await advance(1000);

      routerMock.isFocused = false;
      await view.rerender(<SearchWithPhoto photo={twoFoodsAndSauce} />);
      routerMock.isFocused = true;
      await view.rerender(<SearchWithPhoto photo={twoFoodsAndSauce} />);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });

    it("should open the plate again for a second photo", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      await fillFromPhoto(user);
      await fireEvent(screen.getByLabelText(yourPlate), "accessibilityEscape");
      await advance(1000);

      await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));

      expect(screen.getByLabelText(yourPlate)).toBeOnTheScreen();
    });

    it("should not open the plate for a food put on it by a plus", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await render(<SearchWithPhoto photo={twoFoodsAndSauce}>{<PlusControl />}</SearchWithPhoto>);

      await user.press(screen.getByRole("button", { name: "Plus" }));

      expect(screen.getByRole("button", { name: "Your plate, 1 food" })).toBeOnTheScreen();
      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });
  });

  describe("the Estimate badges and the line", () => {
    it("should show Estimate on each food row, and name each amount as an estimate", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);

      const sheet = await fillFromPhoto(user);

      expect(sheet.getAllByText("Estimate")).toHaveLength(2);
      expect(sheet.getByLabelText(riceAmount)).toHaveProp("value", "180");
      expect(sheet.getByLabelText(chickenAmount)).toHaveProp("value", "150");
    });

    it("should take the badge off the row whose amount is typed, and keep the line while another row is an estimate", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await fireEvent.changeText(sheet.getByLabelText(riceAmount), "200");

      expect(sheet.getAllByText("Estimate")).toHaveLength(1);
      expect(sheet.getByLabelText(riceAmountChanged)).toHaveProp("value", "200");
      expect(sheet.getByText(estimateLine)).toBeOnTheScreen();
    });

    it("should take the line away when the last estimate is changed", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await fireEvent.changeText(sheet.getByLabelText(riceAmount), "200");
      await fireEvent.changeText(sheet.getByLabelText(chickenAmount), "160");

      expect(sheet.queryByText("Estimate")).not.toBeOnTheScreen();
      expect(sheet.queryByText(estimateLine)).not.toBeOnTheScreen();
    });

    it("should keep the badge when the amount is set to what it already reads", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await fireEvent.changeText(sheet.getByLabelText(riceAmount), "180");

      expect(sheet.getAllByText("Estimate")).toHaveLength(2);
    });

    it("should show neither the line nor a badge on a plate no photo filled", async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await render(<SearchWithPhoto photo={[]}>{<PlusControl />}</SearchWithPhoto>);
      await user.press(screen.getByRole("button", { name: "Plus" }));
      await user.press(screen.getByRole("button", { name: "Your plate, 1 food" }));

      const sheet = within(screen.getByLabelText(yourPlate));
      expect(sheet.queryByText(estimateLine)).not.toBeOnTheScreen();
      expect(sheet.queryByText("Estimate")).not.toBeOnTheScreen();
    });
  });

  describe("a food not found", () => {
    it("should be a row after the food rows, with a button to search for it and one to dismiss it, and not be counted", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);

      const sheet = await fillFromPhoto(user);

      expect(sheet.getByText(NOT_FOUND_WORDS)).toBeOnTheScreen();
      expect(sheet.getByText("Not found, so not on your plate")).toBeOnTheScreen();
      expect(sheet.getByRole("button", { name: searchForGreenSauce })).toBeOnTheScreen();
      expect(sheet.getByRole("button", { name: "Dismiss green sauce" })).toBeOnTheScreen();
      expect(sheet.getByText("2 foods")).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: "Your plate, 2 foods" })).toBeOnTheScreen();
      expect(sheet.getByText("On your plate")).toBeOnTheScreen();
    });

    it("should count only the foods in the totals", async () => {
      const { user } = await renderSearch(photoWithNotFound);

      const sheet = await fillFromPhoto(user);

      expect(sheet.getByText("460 kcal")).toBeOnTheScreen();
      expect(sheet.getByText("3 foods")).toBeOnTheScreen();
    });

    it("should be taken off the plate by its X, with the sheet staying for the foods", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: "Dismiss green sauce" }));

      expect(sheet.queryByText(NOT_FOUND_WORDS)).not.toBeOnTheScreen();
      expect(sheet.getByText("2 foods")).toBeOnTheScreen();
      expect(screen.getByLabelText(yourPlate)).toBeOnTheScreen();
    });

    it("should close the sheet, put its words in the search field, take the row away and search for them on Search for it", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: searchForGreenSauce }));
      await advance(1000);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
      expect(screen.getByLabelText("Search foods")).toHaveDisplayValue("green sauce");
      expect(screen.getByText("Not found held: 0")).toBeOnTheScreen();
      expect(mockUseFoodSearch).toHaveBeenCalledWith("green sauce", expect.anything());
    });

    it("should keep the other rows when one is searched for", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: searchForGreenSauce }));
      await advance(1000);

      expect(screen.getByRole("button", { name: "Your plate, 2 foods" })).toBeOnTheScreen();
    });

    it("should close the sheet when the last row of either kind goes, not before", async () => {
      const { user } = await renderSearch(oneFoodAndSauce);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: "Remove Test chicken from your plate" }));
      await advance(1000);

      expect(screen.getByLabelText(yourPlate)).toBeOnTheScreen();
      expect(sheet.getByText("0 foods")).toBeOnTheScreen();

      await user.press(sheet.getByRole("button", { name: "Dismiss green sauce" }));
      await advance(1000);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });
  });

  describe("every food not found", () => {
    it("should show the rows and 0 foods, with no Clear plate, totals, Time row or Log button", async () => {
      const { user } = await renderSearch(photoAllNotFound);

      const sheet = await fillFromPhoto(user);

      expect(sheet.getByRole("heading", { name: yourPlate })).toBeOnTheScreen();
      expect(sheet.getByText("0 foods")).toBeOnTheScreen();
      expect(sheet.getByText(NOT_FOUND_WORDS)).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: /^Log foods?\b/ })).not.toBeOnTheScreen();
      expect(sheet.queryByRole("button", { name: "Clear plate" })).not.toBeOnTheScreen();
      expect(sheet.queryByLabelText("Totals")).not.toBeOnTheScreen();
      expect(sheet.queryByRole("button", { name: /^Time, / })).not.toBeOnTheScreen();
      expect(sheet.queryByText(estimateLine)).not.toBeOnTheScreen();
    });

    it("should draw no plate chip, and hold no not found row once the sheet is closed", async () => {
      const addListener = watchBackButton();
      const { user } = await renderSearch(photoAllNotFound);
      await fillFromPhoto(user);

      await pressBack(addListener);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: /^Your plate/ })).not.toBeOnTheScreen();
      expect(screen.getByText("Not found held: 0")).toBeOnTheScreen();
    });

    it("should also drop the rows when the screen reader's escape gesture closes it", async () => {
      const { user } = await renderSearch(photoAllNotFound);
      await fillFromPhoto(user);

      await fireEvent(screen.getByLabelText(yourPlate), "accessibilityEscape");
      await advance(1000);

      expect(screen.getByText("Not found held: 0")).toBeOnTheScreen();
    });

    it("should close when its last row is dismissed", async () => {
      const { user } = await renderSearch(photoAllNotFound);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: "Dismiss green sauce" }));
      await advance(1000);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
    });

    it("should close and search when its last row is searched for", async () => {
      const { user } = await renderSearch(photoAllNotFound);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: searchForGreenSauce }));
      await advance(1000);

      expect(screen.queryByLabelText(yourPlate)).not.toBeOnTheScreen();
      expect(screen.getByLabelText("Search foods")).toHaveDisplayValue("green sauce");
      expect(screen.getByText("Not found held: 0")).toBeOnTheScreen();
    });

    it("should keep the not found rows of a plate that has foods when the sheet is closed", async () => {
      const addListener = watchBackButton();
      const { user } = await renderSearch(twoFoodsAndSauce);
      await fillFromPhoto(user);

      await pressBack(addListener);

      expect(screen.getByText("Not found held: 1")).toBeOnTheScreen();
    });
  });

  describe("Clear plate", () => {
    it("should take the not found rows too, and bring them back with the foods on Undo", async () => {
      const { user } = await renderSearch(twoFoodsAndSauce);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: "Clear plate" }));
      await advance(1000);

      expect(screen.getByText("Not found held: 0")).toBeOnTheScreen();

      await user.press(screen.getByRole("button", { name: /Undo/ }));

      expect(screen.getByText("Not found held: 1")).toBeOnTheScreen();
      expect(screen.getByText("Foods held: 2")).toBeOnTheScreen();
    });
  });

  describe("Log foods", () => {
    it("should write only the food rows, never a not found row", async () => {
      const { user } = await renderSearch(photoWithNotFound);
      const sheet = await fillFromPhoto(user);

      await user.press(sheet.getByRole("button", { name: "Log foods, 3 foods on your plate" }));

      expect(mockLogEntries).toHaveBeenCalledTimes(1);
      const written = mockLogEntries.mock.calls[0]?.[0];
      expect(written).toHaveLength(3);
      expect(JSON.stringify(written)).not.toContain("green sauce");
    });
  });
});
