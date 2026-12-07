import { describe, expect, it } from "vitest";

import { banana, chickenAndRice, greekYoghurt } from "./sample";
import { isPhotoEstimate } from "../../src/photoLog";
import {
  addToPlate,
  canLogPlate,
  plateItemOfHit,
  plateItemOfRecipe,
  plateReducer,
  plateTotals,
  replacePlateItem,
  setPlateQuantity,
  startingPlate,
} from "../../src/plate";

import type { PlateFoodItem, PlateItem, PlateState } from "../../src/plate";

const NOW = { isNow: true } as const;
const yoghurt = (key: string): PlateFoodItem => plateItemOfHit(key, greekYoghurt);
const bananaRow = (key: string): PlateFoodItem => plateItemOfHit(key, banana);
const fromPhoto = (item: PlateFoodItem): PlateFoodItem => ({ ...item, fromPhoto: true });
const keysOf = (items: readonly PlateItem[]) => items.map((item) => item.key);
const estimatesOf = (items: readonly PlateItem[]) => items.map(isPhotoEstimate);
const greenSauce = { key: "nf-1", words: "green sauce" };
const redSauce = { key: "nf-2", words: "red sauce" };

describe("the photo flag in the plate items", () => {
  describe("setPlateQuantity", () => {
    it("should clear the flag when the new text differs from the row's text", () => {
      const [row] = setPlateQuantity([fromPhoto(yoghurt("a"))], "a", "2");

      expect(row && isPhotoEstimate(row)).toBe(false);
    });

    it("should keep the flag when the new text is the row's text", () => {
      const [row] = setPlateQuantity([fromPhoto(yoghurt("a"))], "a", "1");

      expect(row && isPhotoEstimate(row)).toBe(true);
    });

    it("should leave the flag of the other rows alone", () => {
      const rows = setPlateQuantity([fromPhoto(yoghurt("a")), fromPhoto(bananaRow("b"))], "a", "2");

      expect(estimatesOf(rows)).toEqual([false, true]);
    });

    it("should not bring the flag back when the text goes back to what it was", () => {
      const changed = setPlateQuantity([fromPhoto(yoghurt("a"))], "a", "2");
      const [row] = setPlateQuantity(changed, "a", "1");

      expect(row && isPhotoEstimate(row)).toBe(false);
    });
  });

  describe("replacePlateItem", () => {
    it("should clear the flag even when the replacement is the same food and amount", () => {
      const [row] = replacePlateItem([fromPhoto(yoghurt("a"))], "a", yoghurt("z"));

      expect(row && isPhotoEstimate(row)).toBe(false);
    });

    it("should clear the flag when the replacement carries it", () => {
      const [row] = replacePlateItem([fromPhoto(yoghurt("a"))], "a", fromPhoto(bananaRow("z")));

      expect(row && isPhotoEstimate(row)).toBe(false);
    });
  });

  describe("addToPlate", () => {
    it("should give a photo food merged into a row the person added the flag", () => {
      const [row] = addToPlate([yoghurt("a")], fromPhoto(yoghurt("b")));

      expect(row).toMatchObject({ key: "a", quantity: 2 });
      expect(row && isPhotoEstimate(row)).toBe(true);
    });

    it("should clear the flag of a photo row a food the person adds merges into", () => {
      const [row] = addToPlate([fromPhoto(yoghurt("a"))], yoghurt("b"));

      expect(row).toMatchObject({ key: "a", quantity: 2 });
      expect(row && isPhotoEstimate(row)).toBe(false);
    });

    it("should keep the flag when a photo food merges into a photo row", () => {
      const [row] = addToPlate([fromPhoto(yoghurt("a"))], fromPhoto(yoghurt("b")));

      expect(row && isPhotoEstimate(row)).toBe(true);
    });

    it("should add a recipe as it did, with no flag", () => {
      const rows = addToPlate(
        [fromPhoto(yoghurt("a"))],
        plateItemOfRecipe({ key: "r", recipe: chickenAndRice }),
      );

      expect(estimatesOf(rows)).toEqual([true, false]);
    });
  });
});

describe("plateReducer, a photo on the plate", () => {
  const withPhoto = (): PlateState =>
    plateReducer(plateReducer(startingPlate(NOW), { type: "add", item: bananaRow("a") }), {
      type: "addFromPhoto",
      items: [fromPhoto(yoghurt("b")), fromPhoto(bananaRow("c"))],
      notFound: [greenSauce],
    });

  describe("startingPlate", () => {
    it("should start with no not found entries, nothing cleared and no photo added", () => {
      expect(startingPlate(NOW)).toMatchObject({
        notFound: [],
        clearedNotFound: [],
        photoAddCount: 0,
      });
    });
  });

  describe("addFromPhoto", () => {
    it("should put the photo's rows after the rows already there, in the photo's order", () => {
      const state = withPhoto();

      expect(keysOf(state.items)).toEqual(["a", "b"]);
    });

    it("should merge a photo food into a row of the same food and unit, with the flag set", () => {
      const state = withPhoto();

      expect(state.items[0]).toMatchObject({ key: "a", quantity: 2 });
      expect(estimatesOf(state.items)).toEqual([true, true]);
    });

    it("should append the not found entries", () => {
      const state = plateReducer(withPhoto(), {
        type: "addFromPhoto",
        items: [],
        notFound: [redSauce],
      });

      expect(state.notFound).toEqual([greenSauce, redSauce]);
    });

    it("should count the add and the photo add once each", () => {
      const state = withPhoto();

      expect(state.addCount).toBe(2);
      expect(state.photoAddCount).toBe(1);
    });

    it("should not count a plain add as a photo add", () => {
      const state = plateReducer(startingPlate(NOW), { type: "add", item: yoghurt("a") });

      expect(state.photoAddCount).toBe(0);
    });
  });

  describe("setQuantity and replace", () => {
    it("should clear the flag of the row whose amount changed and keep the others", () => {
      const state = plateReducer(withPhoto(), { type: "setQuantity", key: "b", text: "3" });

      expect(estimatesOf(state.items)).toEqual([true, false]);
    });

    it("should clear the flag of a replaced row", () => {
      const state = plateReducer(withPhoto(), { type: "replace", key: "a", item: bananaRow("a") });

      expect(estimatesOf(state.items)).toEqual([false, true]);
    });
  });

  describe("dismissNotFound", () => {
    it("should remove that entry and no other", () => {
      const both = plateReducer(withPhoto(), {
        type: "addFromPhoto",
        items: [],
        notFound: [redSauce],
      });

      const state = plateReducer(both, { type: "dismissNotFound", key: "nf-1" });

      expect(state.notFound).toEqual([redSauce]);
    });
  });

  describe("clear and restore", () => {
    it("should take the not found entries along with the rows, and give both back on restore", () => {
      const cleared = plateReducer(withPhoto(), { type: "clear" });

      expect(cleared.items).toEqual([]);
      expect(cleared.notFound).toEqual([]);
      expect(cleared.clearedNotFound).toEqual([greenSauce]);

      const restored = plateReducer(cleared, { type: "restore" });

      expect(keysOf(restored.items)).toEqual(["a", "b"]);
      expect(restored.notFound).toEqual([greenSauce]);
      expect(restored.clearedNotFound).toEqual([]);
    });

    it("should clear not found entries when there are no rows", () => {
      const onlyNotFound = plateReducer(startingPlate(NOW), {
        type: "addFromPhoto",
        items: [],
        notFound: [greenSauce],
      });

      const cleared = plateReducer(onlyNotFound, { type: "clear" });

      expect(cleared.notFound).toEqual([]);
      expect(plateReducer(cleared, { type: "restore" }).notFound).toEqual([greenSauce]);
    });

    it("should keep the foods an earlier clear took when a later clear takes only not found entries", () => {
      const clearedFoods = plateReducer(withPhoto(), { type: "clear" });
      const withRedSauce = plateReducer(clearedFoods, {
        type: "addFromPhoto",
        items: [],
        notFound: [redSauce],
      });

      const clearedAgain = plateReducer(withRedSauce, { type: "clear" });
      const restored = plateReducer(clearedAgain, { type: "restore" });

      expect(keysOf(restored.items)).toEqual(["a", "b"]);
      expect(restored.notFound).toEqual([greenSauce, redSauce]);
    });

    it("should leave the counts alone when a photo adds nothing", () => {
      const before = withPhoto();

      expect(plateReducer(before, { type: "addFromPhoto", items: [], notFound: [] })).toBe(before);
    });

    it("should stay a no-op when there is nothing at all", () => {
      const empty = startingPlate(NOW);

      expect(plateReducer(empty, { type: "clear" })).toBe(empty);
    });

    it("should keep a not found entry added since the clear after the restored ones", () => {
      const cleared = plateReducer(withPhoto(), { type: "clear" });
      const later = plateReducer(cleared, {
        type: "addFromPhoto",
        items: [],
        notFound: [redSauce],
      });

      expect(plateReducer(later, { type: "restore" }).notFound).toEqual([greenSauce, redSauce]);
    });
  });

  describe("a not found entry on the plate", () => {
    it("should not make an empty plate loggable", () => {
      const onlyNotFound = plateReducer(startingPlate(NOW), {
        type: "addFromPhoto",
        items: [],
        notFound: [greenSauce],
      });

      expect(canLogPlate(onlyNotFound.items)).toBe(false);
      expect(plateTotals(onlyNotFound.items).kcal).toBe(0);
    });
  });
});
