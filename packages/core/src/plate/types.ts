import type { LoggableRecipe } from "../diary/recipeSnapshotQuantity";
import type { RecipeEntryUnit } from "../diary/schemas";

/** The four values a plate shows, for an amount or for one of a unit. A value a food does not give counts as 0. */
export type PlateValues = {
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
};

/**
 * What a food on the plate is counted in: grams, millilitres, or a count of one of its portions. A portion
 * keeps its label and its size (a food per portion has none), so the row scales and is worded with no food loaded, and `portionId` is null
 * for a portion that was replaced since a Recent entry was logged.
 */
export type PlateFoodUnit =
  | { kind: "g" }
  | { kind: "ml" }
  | {
      kind: "portion";
      portionId: string | null;
      label: string;
      /** Left out for the count portion of a food per portion, which has no size. */
      size?: { amount: number; unit: "g" | "ml" };
    };

type PlateItemBase = {
  /** Names the row for as long as it is on the plate. A merge keeps the existing row's key. */
  key: string;
  /** What the person typed in the row's amount field. */
  quantityText: string;
  /** What the text reads as: a number above 0, or 0 while the text is empty, 0, negative or not a number. */
  quantity: number;
  /** The values for one of the unit (one gram, one millilitre, one portion, one serving), so a row scales by itself. */
  perUnit: PlateValues;
};

export type PlateFoodItem = PlateItemBase & {
  kind: "food";
  foodId: string;
  name: string;
  unit: PlateFoodUnit;
  /** True for a row a photo made, and cleared when the person changes its amount or unit (`isPhotoEstimate`). */
  fromPhoto?: true;
};

export type PlateRecipeItem = PlateItemBase & {
  kind: "recipe";
  /** The recipe as the search holds it, which is what logging a recipe entry is made from. */
  recipe: LoggableRecipe;
  unit: RecipeEntryUnit;
};

export type PlateItem = PlateFoodItem | PlateRecipeItem;

/** When the plate is logged: the moment Log foods is pressed, or a clock time (`HH:mm`) on the plate's day. */
export type PlateTime = { isNow: true } | { isNow: false; time: string };

/** A food a photo named that the catalogue does not have. It is shown on the plate, never counted and never logged. */
export type PlateNotFound = {
  /** Names the entry for as long as it is on the plate. */
  key: string;
  /** The words the photo gave: "green sauce". */
  words: string;
};
