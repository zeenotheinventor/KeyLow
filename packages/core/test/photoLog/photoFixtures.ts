import type { AmountPortion } from "../../src/diary";
import type { PhotoMatchedItem } from "../../src/photoLog";

// Made-up foods with round numbers. No real diary and no real product.
const TEST_RICE_ID = "00000000-0000-4000-8000-0000000000b1";
const TEST_JUICE_ID = "00000000-0000-4000-8000-0000000000b2";
const TEST_BOWL_ID = "00000000-0000-4000-8000-0000000000b3";

export type PhotoTestFood = PhotoMatchedItem["food"];

/** Per 100 g: 100 kcal, 10 g protein, 20 g carbohydrate, 5 g fat. */
export const testRice: PhotoTestFood = {
  id: TEST_RICE_ID,
  name: "Test rice",
  basis: "per_100g",
  density_g_per_ml: null,
  kcal: 100,
  protein_g: 10,
  carbs_g: 20,
  fat_g: 5,
  fibre_g: null,
  source: "user",
  source_ref: null,
  food_group: null,
};

export const testRiceCup: AmountPortion = {
  id: "00000000-0000-4000-8000-0000000000c1",
  label: "1 cup",
  grams: 150,
  ml: null,
};

export const testRicePortions: AmountPortion[] = [testRiceCup];

/** Per 100 ml: 50 kcal, 1 g protein, 12 g carbohydrate, 0 g fat. */
export const testJuice: PhotoTestFood = {
  id: TEST_JUICE_ID,
  name: "Test juice",
  basis: "per_100ml",
  density_g_per_ml: 1,
  kcal: 50,
  protein_g: 1,
  carbs_g: 12,
  fat_g: 0,
  fibre_g: null,
  source: "user",
  source_ref: null,
  food_group: null,
};

export const testJuicePortions: AmountPortion[] = [
  { id: "00000000-0000-4000-8000-0000000000c2", label: "1 glass", grams: null, ml: 250 },
];

/** One whole bowl: 400 kcal, 20 g protein, 50 g carbohydrate, 10 g fat. */
export const testBowl: PhotoTestFood = {
  id: TEST_BOWL_ID,
  name: "Test bowl",
  basis: "per_portion",
  density_g_per_ml: null,
  kcal: 400,
  protein_g: 20,
  carbs_g: 50,
  fat_g: 10,
  fibre_g: null,
  source: "user",
  source_ref: null,
  food_group: null,
};

export const TEST_BOWL_PORTION_ID = "00000000-0000-4000-8000-0000000000c3";

/** The count portion of a food per portion: it has a label and no size. */
export const testBowlPortions: AmountPortion[] = [
  { id: TEST_BOWL_PORTION_ID, label: "1 bowl", grams: null, ml: null },
];
