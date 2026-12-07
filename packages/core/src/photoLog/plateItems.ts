import { PHOTO_GRAMS_STEP, PHOTO_LIQUID_GRAMS_PER_ML } from "./limits";
import { plateItemOfPickedFood } from "../plate/buildPlateItem";

import type { PhotoMatchedItem, PhotoReadItem } from "./contract";
import type { PlateFoodItem, PlateItem } from "../plate/types";

/** What the plate gets from a photo: the foods found, and the words of the foods that were not. */
export type PhotoPlateItems = {
  items: PlateFoodItem[];
  notFound: { words: string }[];
};

// The nearest step, and never less than one: a food that was seen is on the plate with an amount to correct.
const roundToStep = (amount: number): number =>
  Math.max(PHOTO_GRAMS_STEP, Math.round(amount / PHOTO_GRAMS_STEP) * PHOTO_GRAMS_STEP);

// A food stored per portion is counted in its portion that has no size, and the model's amount is ignored.
function plateItemOfMatched(item: PhotoMatchedItem, key: string): PlateFoodItem | undefined {
  const { food, portions, grams } = item;
  if (food.basis === "per_portion") {
    const countPortion = portions.find((portion) => portion.grams === null && portion.ml === null);

    return countPortion === undefined
      ? undefined
      : plateItemOfPickedFood({
          key,
          food,
          portions,
          amount: { unit: "portion", quantity: 1, portion: countPortion },
        });
  }
  const amount =
    food.basis === "per_100ml"
      ? ({ unit: "ml", quantity: roundToStep(grams / PHOTO_LIQUID_GRAMS_PER_ML) } as const)
      : ({ unit: "g", quantity: roundToStep(grams) } as const);

  return plateItemOfPickedFood({ key, food, portions, amount });
}

/**
 * The plate items for the foods a photo was matched to, in the model's order, with the words of the foods the
 * catalogue did not have. Each is built by `plateItemOfPickedFood`, so every number comes from the food row and
 * none from the model, and each row is flagged `fromPhoto`. One item comes back for each matched item, in the
 * model's order. A food per portion with no portion to count is listed as not found, never guessed.
 */
export function plateItemsOfPhoto(
  items: readonly PhotoReadItem[],
  makeKey: () => string,
): PhotoPlateItems {
  const result: PhotoPlateItems = { items: [], notFound: [] };
  for (const item of items) {
    const plateItem = item.status === "matched" ? plateItemOfMatched(item, makeKey()) : undefined;
    if (plateItem === undefined) {
      result.notFound.push({ words: item.words });
    } else {
      result.items.push({ ...plateItem, fromPhoto: true });
    }
  }

  return result;
}

/** True for a row a photo made and the person has not changed since, so the screens say "estimate". Clearing the flag on a change is the plate reducer's rule. */
export const isPhotoEstimate = (item: PlateItem): boolean =>
  item.kind === "food" && item.fromPhoto === true;
