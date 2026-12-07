import { describe, expect, it } from "vitest";

import {
  TEST_BOWL_PORTION_ID,
  testBowl,
  testBowlPortions,
  testJuice,
  testJuicePortions,
  testRice,
  testRicePortions,
} from "./photoFixtures";
import { isPhotoEstimate, plateItemsOfPhoto } from "../../src/photoLog";
import { plateItemOfPickedFood, plateItemOfRecipe } from "../../src/plate";
import { chickenAndRice } from "../plate/sample";

import type { PhotoMatchedItem, PhotoReadItem } from "../../src/photoLog";

const rice = (grams: number): PhotoMatchedItem => ({
  status: "matched",
  words: "rice",
  grams,
  food: testRice,
  portions: testRicePortions,
});

const juice = (grams: number): PhotoMatchedItem => ({
  status: "matched",
  words: "orange juice",
  grams,
  food: testJuice,
  portions: testJuicePortions,
});

const bowl = (grams: number): PhotoMatchedItem => ({
  status: "matched",
  words: "soup",
  grams,
  food: testBowl,
  portions: testBowlPortions,
});

const notFound = (words: string): PhotoReadItem => ({ status: "not_found", words, grams: 30 });

function counter() {
  let next = 0;
  return () => `photo-${(next += 1)}`;
}

describe("plateItemsOfPhoto", () => {
  it("should give nothing for an empty list", () => {
    expect(plateItemsOfPhoto([], counter())).toEqual({ items: [], notFound: [] });
  });

  it("should make a matched food a plate item through plateItemOfPickedFood, flagged as from a photo", () => {
    const { items } = plateItemsOfPhoto([rice(150)], () => "row-1");
    const made = plateItemOfPickedFood({
      key: "row-1",
      food: testRice,
      portions: testRicePortions,
      amount: { unit: "g", quantity: 150 },
    });

    expect(items).toEqual([{ ...made, fromPhoto: true }]);
  });

  it("should take every number from the food row and none from the model", () => {
    const { items } = plateItemsOfPhoto([rice(150), rice(400)], counter());

    for (const item of items) {
      expect(item.perUnit.kcal).toBeCloseTo((testRice.kcal ?? 0) / 100, 9);
      expect(item.perUnit.protein_g).toBeCloseTo((testRice.protein_g ?? 0) / 100, 9);
      expect(item.perUnit.carbs_g).toBeCloseTo((testRice.carbs_g ?? 0) / 100, 9);
      expect(item.perUnit.fat_g).toBeCloseTo((testRice.fat_g ?? 0) / 100, 9);
    }
  });

  it.each([
    [2, 5],
    [3, 5],
    [7, 5],
    [7.5, 10],
    [150, 150],
    [152, 150],
    [153, 155],
    [1_998, 2_000],
  ])("should round %j g to %j g", (grams, expected) => {
    const { items } = plateItemsOfPhoto([rice(grams)], counter());

    expect(items[0]?.quantity).toBe(expected);
    expect(items[0]?.quantityText).toBe(String(expected));
    expect(items[0]?.unit).toEqual({ kind: "g" });
  });

  it("should give millilitres for a food stored per 100 ml", () => {
    const { items } = plateItemsOfPhoto([juice(247)], counter());

    expect(items[0]?.unit).toEqual({ kind: "ml" });
    expect(items[0]?.quantity).toBe(245);
    expect(items[0]?.perUnit.kcal).toBeCloseTo(0.5, 9);
  });

  it("should give 1 of the count portion for a food stored per portion, whatever the model said", () => {
    const { items } = plateItemsOfPhoto([bowl(300), bowl(1_500)], counter());

    for (const item of items) {
      expect(item.quantity).toBe(1);
      expect(item.unit).toEqual({
        kind: "portion",
        portionId: TEST_BOWL_PORTION_ID,
        label: "1 bowl",
      });
      expect(item.perUnit).toEqual({ kcal: 400, protein_g: 20, carbs_g: 50, fat_g: 10 });
    }
  });

  it("should take the first count portion of a food stored per portion", () => {
    const portions = [
      { id: "00000000-0000-4000-8000-0000000000d1", label: "1 big bowl", grams: null, ml: null },
      ...testBowlPortions,
    ];
    const { items } = plateItemsOfPhoto([{ ...bowl(300), portions }], counter());

    expect(items[0]?.unit).toMatchObject({ label: "1 big bowl" });
  });

  it("should leave out a food stored per portion that has no count portion, and say it was not found", () => {
    const sized = [
      { id: "00000000-0000-4000-8000-0000000000d2", label: "1 cup", grams: 200, ml: null },
    ];

    expect(plateItemsOfPhoto([{ ...bowl(300), portions: sized }], counter())).toEqual({
      items: [],
      notFound: [{ words: "soup" }],
    });
  });

  it("should list a not found item by its words and not put it on the plate", () => {
    expect(plateItemsOfPhoto([notFound("green sauce")], counter())).toEqual({
      items: [],
      notFound: [{ words: "green sauce" }],
    });
  });

  it("should keep the model's order for foods and for not found words", () => {
    const result = plateItemsOfPhoto(
      [juice(250), notFound("green sauce"), rice(150), notFound("mystery pie")],
      counter(),
    );

    expect(result.items.map((item) => item.name)).toEqual(["Test juice", "Test rice"]);
    expect(result.notFound).toEqual([{ words: "green sauce" }, { words: "mystery pie" }]);
  });

  it("should return one plate item for each matched item, each with its own key", () => {
    const { items } = plateItemsOfPhoto([rice(150), rice(100)], counter());

    expect(items.map((item) => [item.key, item.quantity])).toEqual([
      ["photo-1", 150],
      ["photo-2", 100],
    ]);
  });

  it("should flag every item it returns as from a photo", () => {
    const { items } = plateItemsOfPhoto([rice(150), juice(250), bowl(300)], counter());

    expect(items.map((item) => item.fromPhoto)).toEqual([true, true, true]);
  });

  it("should not ask for a key for a not found item", () => {
    const makeKey = counter();
    plateItemsOfPhoto([notFound("green sauce"), rice(150)], makeKey);

    expect(makeKey()).toBe("photo-2");
  });
});

describe("isPhotoEstimate", () => {
  const [row] = plateItemsOfPhoto([rice(150)], counter()).items;

  it("should be true for a row the photo made", () => {
    expect(row && isPhotoEstimate(row)).toBe(true);
  });

  it("should be false for a row that did not come from a photo", () => {
    const fromPicker = plateItemOfPickedFood({
      key: "row-9",
      food: testRice,
      portions: testRicePortions,
      amount: { unit: "g", quantity: 100 },
    });

    expect(isPhotoEstimate(fromPicker)).toBe(false);
  });

  it("should be false for a recipe row", () => {
    const recipeRow = plateItemOfRecipe({ key: "row-10", recipe: chickenAndRice });

    expect(isPhotoEstimate(recipeRow)).toBe(false);
  });
});
