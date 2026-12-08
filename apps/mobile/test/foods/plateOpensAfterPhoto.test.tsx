import { render, screen, userEvent } from "@testing-library/react-native";
import { Pressable } from "react-native";

import { resetApiClientMock } from "./support/apiClientMock";
import { PlateOpensAfterPhoto } from "../../components/FoodSearch/PlateSheet/PlateOpensAfterPhoto";
import { photoMatchedItems } from "../../components/FoodSearch/PlateSheet/PlateSheetContent/photoStoryItems";
import { requestPlateOpen, takePlateOpenRequest } from "../../lib/photoLog";
import { PlateProvider, usePlate } from "../../lib/plate";
import { resetRouterMock, routerMock } from "../support/expoRouterMock";

// The plate asks to be opened after a photo only while the search is the screen in front.

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
jest.mock(
  "@keylow/api-client",
  () => jest.requireActual<{ mockApiClient: unknown }>("./support/apiClientMock").mockApiClient,
);
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
    removeItem: () => Promise.resolve(),
  },
}));

// Stands in for the photo screen: it fills the plate through the plate's one way in.
function FillFromPhoto() {
  const { addFromPhoto } = usePlate();

  return (
    <Pressable
      role="button"
      aria-label="Fill the plate from a photo"
      onPress={() => {
        addFromPhoto(photoMatchedItems);
      }}
    />
  );
}

const withOpener = (onOpen: () => void) => (
  <PlateProvider>
    <FillFromPhoto />
    <PlateOpensAfterPhoto onOpen={onOpen} />
  </PlateProvider>
);

describe("PlateOpensAfterPhoto", () => {
  beforeEach(() => {
    resetRouterMock();
    resetApiClientMock();
    takePlateOpenRequest();
  });

  it("should not ask to open while the search is not the screen in front, and ask once when it is", async () => {
    const onOpen = jest.fn();
    const user = userEvent.setup();
    const view = await render(withOpener(onOpen));
    routerMock.isFocused = false;
    await view.rerender(withOpener(onOpen));

    await user.press(screen.getByRole("button", { name: "Fill the plate from a photo" }));

    expect(onOpen).not.toHaveBeenCalled();

    routerMock.isFocused = true;
    await view.rerender(withOpener(onOpen));

    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  // A photo started from the launcher has no search under it, so the search that replaces the photo screen is
  // drawn after the plate was filled, and the photo screen asks for the plate to be opened as it goes.
  describe("when the photo screen asked for the plate to open", () => {
    it("should ask to open as the search first draws, once", async () => {
      const onOpen = jest.fn();
      requestPlateOpen();

      const view = await render(withOpener(onOpen));
      await view.rerender(withOpener(onOpen));

      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("should wait until the search is the screen in front", async () => {
      const onOpen = jest.fn();
      requestPlateOpen();
      routerMock.isFocused = false;
      const view = await render(withOpener(onOpen));
      expect(onOpen).not.toHaveBeenCalled();

      routerMock.isFocused = true;
      await view.rerender(withOpener(onOpen));

      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("should not ask to open as the search first draws when nothing asked", async () => {
      const onOpen = jest.fn();

      await render(withOpener(onOpen));

      expect(onOpen).not.toHaveBeenCalled();
    });
  });
});
