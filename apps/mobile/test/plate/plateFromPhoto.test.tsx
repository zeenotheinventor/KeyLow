import { isPhotoEstimate } from "@keylow/core/photoLog";
import { onlineManager } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";

import { withPlate } from "./support/plateHarness";
import { oatBarInGrams } from "./support/plateItems";
import {
  photoAllNotFound,
  photoMatchedItems,
  photoWithNotFound,
} from "../../components/FoodSearch/PlateSheet/PlateSheetContent/photoStoryItems";
import { usePlate } from "../../lib/plate";
import { resetApiClientMock } from "../foods/support/apiClientMock";

// The plate a photo fills: its foods join the plate as estimates, and the foods not found are held beside it.

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: () => Promise.resolve(null),
    setItem: () => Promise.resolve(),
    removeItem: () => Promise.resolve(),
  },
}));
jest.mock(
  "@keylow/api-client",
  () =>
    jest.requireActual<{ mockApiClient: unknown }>("../foods/support/apiClientMock").mockApiClient,
);

const renderPlate = () => renderHook(() => usePlate(), { wrapper: withPlate() });
const keysOf = (items: readonly { key: string }[]) => items.map(({ key }) => key);

describe("the plate a photo fills", () => {
  beforeEach(() => {
    resetApiClientMock();
    onlineManager.setOnline(true);
  });

  it("should start with no not found rows and no photo added", async () => {
    const { result } = await renderPlate();

    expect(result.current.notFound).toEqual([]);
    expect(result.current.photoAddCount).toBe(0);
  });

  describe("addFromPhoto", () => {
    it("should put the matched foods on the plate as estimates, in the photo's order, with keys of their own", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto(photoWithNotFound);
      });

      expect(result.current.items.map((item) => item.kind === "food" && item.name)).toEqual([
        "Test chicken",
        "Test rice",
        "Test broccoli",
      ]);
      expect(result.current.items.every(isPhotoEstimate)).toBe(true);
      expect(new Set(keysOf(result.current.items)).size).toBe(3);
    });

    it("should hold the words of a food not found, with a key, and count only the foods", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto(photoWithNotFound);
      });

      expect(result.current.notFound.map(({ words }) => words)).toEqual(["green sauce"]);
      expect(result.current.notFound[0]?.key).toBeTruthy();
      expect(result.current.count).toBe(3);
      expect(result.current.photoAddCount).toBe(1);
    });

    it("should not give a food row and a not found row the same key", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto([...photoWithNotFound, ...photoAllNotFound]);
      });

      const keys = [...keysOf(result.current.items), ...keysOf(result.current.notFound)];
      expect(new Set(keys).size).toBe(keys.length);
    });

    it("should leave the plate loggable by its foods alone", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto(photoWithNotFound);
      });

      expect(result.current.totals.kcal).toBe(460);
    });

    it("should not make a plate of only not found foods loggable", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto(photoAllNotFound);
      });

      expect(result.current.count).toBe(0);
      expect(result.current.notFound).toHaveLength(1);
      expect(result.current.totals.kcal).toBe(0);
    });

    it("should not be possible to log a plate of only not found foods, though one with a food is", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.addFromPhoto(photoMatchedItems.slice(0, 1));
      });
      expect(result.current.canLog).toBe(true);

      await act(() => {
        result.current.clear();
      });
      await act(() => {
        result.current.addFromPhoto(photoAllNotFound);
      });

      expect(result.current.notFound).toHaveLength(1);
      expect(result.current.canLog).toBe(false);
    });

    it("should leave the plate and the photo count alone when a photo gives nothing", async () => {
      const { result } = await renderPlate();

      await act(() => {
        result.current.addFromPhoto([]);
      });

      expect(result.current.photoAddCount).toBe(0);
      expect(result.current.addCount).toBe(0);
    });

    it("should put the photo's foods after the foods already there", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.add((key) => oatBarInGrams(key));
      });

      await act(() => {
        result.current.addFromPhoto(photoMatchedItems);
      });

      expect(result.current.count).toBe(4);
      const [first] = result.current.items;
      expect(first && isPhotoEstimate(first)).toBe(false);
    });
  });

  describe("amounts", () => {
    it("should end the estimate of the row whose amount was typed, and no other", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.addFromPhoto(photoMatchedItems);
      });
      const [, rice] = result.current.items;

      await act(() => {
        result.current.setQuantity(rice?.key ?? "", "200");
      });

      expect(result.current.items.map(isPhotoEstimate)).toEqual([true, false, true]);
    });
  });

  describe("dismissNotFound", () => {
    it("should remove that row and leave the others", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.addFromPhoto([
          ...photoWithNotFound,
          { status: "not_found", words: "red sauce", grams: 20 },
        ]);
      });
      const green = result.current.notFound.find((entry) => entry.words === "green sauce");

      await act(() => {
        result.current.dismissNotFound(green?.key ?? "");
      });

      expect(result.current.notFound.map((entry) => entry.words)).toEqual(["red sauce"]);
    });
  });

  describe("dismissAllNotFound", () => {
    it("should remove every not found row and keep the foods", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.addFromPhoto([
          ...photoWithNotFound,
          { status: "not_found", words: "red sauce", grams: 20 },
        ]);
      });

      await act(() => {
        result.current.dismissAllNotFound();
      });

      expect(result.current.notFound).toEqual([]);
      expect(result.current.count).toBe(3);
    });
  });

  describe("clear and restore", () => {
    it("should clear the not found rows with the foods, and bring both back", async () => {
      const { result } = await renderPlate();
      await act(() => {
        result.current.addFromPhoto(photoWithNotFound);
      });

      await act(() => {
        result.current.clear();
      });

      expect(result.current.count).toBe(0);
      expect(result.current.notFound).toEqual([]);

      await act(() => {
        result.current.restore();
      });

      expect(result.current.count).toBe(3);
      expect(result.current.notFound.map((entry) => entry.words)).toEqual(["green sauce"]);
    });
  });
});
