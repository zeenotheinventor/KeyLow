import type { PhotoMatchedItem, PhotoReadItem } from "@keylow/core/photoLog";

// Made-up foods for the plate's photo stories and tests, with the numbers of the `plate · from-photo` board:
// 150 g, 180 g and 80 g come to 222, 216 and 22 kcal, 460 kcal in all. No photo and no real diary.

type PhotoStoryFood = PhotoMatchedItem["food"];

function food(
  id: string,
  name: string,
  per100g: Pick<PhotoStoryFood, "kcal" | "protein_g" | "carbs_g" | "fat_g">,
): PhotoStoryFood {
  return {
    id,
    name,
    basis: "per_100g",
    density_g_per_ml: null,
    fibre_g: null,
    source: "user",
    source_ref: null,
    food_group: null,
    ...per100g,
  };
}

function matched(words: string, grams: number, photoFood: PhotoStoryFood): PhotoMatchedItem {
  return { status: "matched", words, grams, food: photoFood, portions: [] };
}

/** The synthetic photo: three foods the catalogue has, in the photo's order, and one it does not. */
export const photoMatchedItems: PhotoMatchedItem[] = [
  matched(
    "chicken",
    150,
    food("00000000-0000-4000-8000-0000000000e1", "Test chicken", {
      kcal: 148,
      protein_g: 32,
      carbs_g: 0,
      fat_g: 2.2,
    }),
  ),
  matched(
    "rice",
    180,
    food("00000000-0000-4000-8000-0000000000e2", "Test rice", {
      kcal: 120,
      protein_g: 2.72,
      carbs_g: 26.67,
      fat_g: 0.39,
    }),
  ),
  matched(
    "broccoli",
    80,
    food("00000000-0000-4000-8000-0000000000e3", "Test broccoli", {
      kcal: 27.5,
      protein_g: 3.25,
      carbs_g: 2.75,
      fat_g: 0.5,
    }),
  ),
];

/** The words of the one food the synthetic photo names that the catalogue does not have. */
export const NOT_FOUND_WORDS = "green sauce";

const notFoundItem = (words: string): PhotoReadItem => ({ status: "not_found", words, grams: 30 });

/** Three foods found and one not: the `plate · from-photo-not-found` board. */
export const photoWithNotFound: PhotoReadItem[] = [
  ...photoMatchedItems,
  notFoundItem(NOT_FOUND_WORDS),
];

/** Every food in the photo is one the catalogue does not have. */
export const photoAllNotFound: PhotoReadItem[] = [notFoundItem(NOT_FOUND_WORDS)];
