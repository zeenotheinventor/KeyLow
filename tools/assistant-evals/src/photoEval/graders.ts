import { PHOTO_LIQUID_GRAMS_PER_ML, previewAmount } from "@keylow/core";

import type { ManifestItem, ManifestPhoto } from "./manifest.ts";
import type { PhotoMatchedItem, PhotoReadItem, PhotoReadResult } from "@keylow/core";

// The graders of the photo eval (KEY-1168). Each is a pure function over what a run recorded, so a worked
// example in a test is the whole proof. Nothing here reads a file or calls a model.

/** What a run records for one photo: what the manifest says, what the route answered and what it cost. */
export type PhotoRun = Readonly<{
  photo: Pick<ManifestPhoto, "file" | "kind" | "items">;
  result: PhotoReadResult;
  wallMilliseconds: number;
  /** The summed `cost_usd_micros` of the photo's usage rows, the image call and the pick call. */
  costUsdMicros: number;
}>;

const MICROS_PER_USD = 1_000_000;
const PORTION_WITHIN_PERCENT = 25;

const proposedItemsOf = ({ result }: PhotoRun): readonly PhotoReadItem[] =>
  result.kind === "foods" ? result.items : [];

const share = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;

const median = (values: readonly number[]): number | null => {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  const lower = sorted[middle - 1];
  if (upper === undefined) {
    return null;
  }

  return sorted.length % 2 === 1 || lower === undefined ? upper : (lower + upper) / 2;
};

/** The nearest rank percentile: the value at rank ceil(p * n) of the sorted values. */
const percentile = (values: readonly number[], fraction: number): number | null => {
  const sorted = [...values].sort((first, second) => first - second);

  return sorted[Math.ceil(fraction * sorted.length) - 1] ?? null;
};

const isFoodPhoto = ({ photo }: PhotoRun) => photo.kind === "food";

// Words are lower-cased runs of letters and digits, so case and punctuation never matter and a name only ever fits
// as whole words: "rice" fits "fried rice" and not "licorice". A plural is left to an alias, because nothing folds it.
const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");

// Whether the needle's words appear in the haystack as one consecutive run. An empty needle never does.
function containsRun(haystack: readonly string[], needle: readonly string[]): boolean {
  if (needle.length === 0) {
    return false;
  }
  for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    if (needle.every((word, offset) => haystack[start + offset] === word)) {
      return true;
    }
  }

  return false;
}

// How well a name fits a proposal: the length of the words they share, which is the whole of the shorter of the
// two, or 0 when neither is a run of whole words inside the other.
function fitStrength(proposedWords: string, name: string): number {
  const proposed = wordsOf(proposedWords);
  const wanted = wordsOf(name);
  if (containsRun(proposed, wanted)) {
    return wanted.join(" ").length;
  }

  return containsRun(wanted, proposed) ? proposed.join(" ").length : 0;
}

const strengthOf = (proposed: PhotoReadItem, weighed: ManifestItem): number =>
  Math.max(
    0,
    ...[weighed.name, ...weighed.aliases].map((name) => fitStrength(proposed.words, name)),
  );

type Pair = { weighed: ManifestItem; proposed: PhotoReadItem };

type Pairing = {
  pairs: Pair[];
  unpairedProposals: PhotoReadItem[];
  unpairedWeighed: ManifestItem[];
};

type Candidate = Pair & { strength: number };

const compare = <Value extends number | string>(first: Value, second: Value): number =>
  first < second ? -1 : first > second ? 1 : 0;

// The strongest fit first. A tie goes to an item that can be seen, so one nobody can see never takes a proposal
// from one that can. What still ties is settled by the grams and the words, so the manifest order never matters.
const byPriority = (first: Candidate, second: Candidate): number =>
  compare(second.strength, first.strength) ||
  compare(Number(second.weighed.visible), Number(first.weighed.visible)) ||
  compare(second.weighed.grams, first.weighed.grams) ||
  compare(second.proposed.grams, first.proposed.grams) ||
  compare(first.weighed.name, second.weighed.name) ||
  compare(first.proposed.words, second.proposed.words);

/**
 * Pairs weighed items with proposed items, each used once, taking the best fit first: the longest matching name
 * or alias, then an item that can be seen before one that cannot.
 */
function pairItems(weighed: readonly ManifestItem[], proposals: readonly PhotoReadItem[]): Pairing {
  const candidates = weighed
    .flatMap((item) =>
      proposals.map((proposed) => ({
        weighed: item,
        proposed,
        strength: strengthOf(proposed, item),
      })),
    )
    .filter(({ strength }) => strength > 0)
    .sort(byPriority);
  const pairs: Pair[] = [];
  const usedWeighed = new Set<ManifestItem>();
  const usedProposals = new Set<PhotoReadItem>();
  for (const { weighed: item, proposed } of candidates) {
    if (!usedWeighed.has(item) && !usedProposals.has(proposed)) {
      pairs.push({ weighed: item, proposed });
      usedWeighed.add(item);
      usedProposals.add(proposed);
    }
  }

  return {
    pairs,
    unpairedProposals: proposals.filter((proposed) => !usedProposals.has(proposed)),
    unpairedWeighed: weighed.filter((item) => !usedWeighed.has(item)),
  };
}

const pairingOf = (run: PhotoRun): Pairing => pairItems(run.photo.items, proposedItemsOf(run));

export type IdentificationFigures = Readonly<{
  visibleItems: number;
  identifiedItems: number;
  /** Proposals on food photos, less those that name an item nobody can see (they are neither right nor wrong). */
  proposedItems: number;
  rightProposals: number;
  recall: number | null;
  precision: number | null;
}>;

/** Recall of the visible weighed items and precision of the proposals, over every food photo. */
export function gradeIdentification(runs: readonly PhotoRun[]): IdentificationFigures {
  let visibleItems = 0;
  let identifiedItems = 0;
  let proposedItems = 0;
  let rightProposals = 0;
  for (const run of runs.filter(isFoodPhoto)) {
    const { pairs, unpairedProposals } = pairingOf(run);
    const identified = pairs.filter(({ weighed }) => weighed.visible).length;
    visibleItems += run.photo.items.filter(({ visible }) => visible).length;
    identifiedItems += identified;
    rightProposals += identified;
    proposedItems += identified + unpairedProposals.length;
  }

  return {
    visibleItems,
    identifiedItems,
    proposedItems,
    rightProposals,
    recall: share(identifiedItems, visibleItems),
    precision: share(rightProposals, proposedItems),
  };
}

export type CatalogueMatchFigures = Readonly<{
  proposedItems: number;
  matched: number;
  rate: number | null;
}>;

/** The share of proposed items, over every photo, that the catalogue matched. */
export function gradeCatalogueMatch(runs: readonly PhotoRun[]): CatalogueMatchFigures {
  const proposals = runs.flatMap(proposedItemsOf);
  const matched = proposals.filter(({ status }) => status === "matched").length;

  return { proposedItems: proposals.length, matched, rate: share(matched, proposals.length) };
}

export type PortionErrorFigures = Readonly<{
  pairs: number;
  medianPercentError: number | null;
  meanPercentError: number | null;
  shareWithin25Percent: number | null;
}>;

/** The absolute percent error of the proposed grams against the weighed grams, for each identified pair. */
export function gradePortionError(runs: readonly PhotoRun[]): PortionErrorFigures {
  const errors = runs
    .filter(isFoodPhoto)
    .flatMap((run) => pairingOf(run).pairs)
    .filter(({ weighed }) => weighed.visible)
    .map(
      ({ weighed, proposed }) => (Math.abs(proposed.grams - weighed.grams) / weighed.grams) * 100,
    );

  return {
    pairs: errors.length,
    medianPercentError: median(errors),
    meanPercentError: mean(errors),
    shareWithin25Percent: share(
      errors.filter((error) => error <= PORTION_WITHIN_PERCENT).length,
      errors.length,
    ),
  };
}

// The kcal of a matched food at an amount in grams, worked out by core's own amount helper, or null for a food
// stored per portion, which has no weight to compare.
function kcalAt(item: PhotoMatchedItem, grams: number): number | null {
  const { food, portions } = item;
  if (food.basis === "per_portion") {
    return null;
  }
  const preview =
    food.basis === "per_100ml"
      ? previewAmount(food, portions, "ml", String(grams / PHOTO_LIQUID_GRAMS_PER_ML))
      : previewAmount(food, portions, "g", String(grams));

  return preview.hero.values?.kcal ?? null;
}

export type CalorieErrorFigures = Readonly<{
  /** The food photos that gave an error: at least one pair with a matched food of known weight. */
  photos: number;
  medianPercentError: number | null;
  /** The weighed items, over every food photo, with no matched food. They are on neither side of a plate's sum. */
  leftOutItems: number;
}>;

/**
 * For each food photo, the kcal of the matched foods at the proposed grams against the kcal of the same
 * foods at the weighed grams, as an absolute percent error, and the median over the photos. A weighed item
 * with no matched food is left out of both sides and counted in `leftOutItems`.
 */
export function gradeCalorieError(runs: readonly PhotoRun[]): CalorieErrorFigures {
  const errors: number[] = [];
  let leftOutItems = 0;
  for (const run of runs.filter(isFoodPhoto)) {
    const { pairs, unpairedWeighed } = pairingOf(run);
    let proposedKcal = 0;
    let weighedKcal = 0;
    let comparedItems = 0;
    for (const { weighed, proposed } of pairs) {
      const atProposed = proposed.status === "matched" ? kcalAt(proposed, proposed.grams) : null;
      const atWeighed = proposed.status === "matched" ? kcalAt(proposed, weighed.grams) : null;
      if (atProposed === null || atWeighed === null) {
        leftOutItems += 1;
      } else {
        proposedKcal += atProposed;
        weighedKcal += atWeighed;
        comparedItems += 1;
      }
    }
    leftOutItems += unpairedWeighed.length;
    if (comparedItems > 0 && weighedKcal > 0) {
      errors.push((Math.abs(proposedKcal - weighedKcal) / weighedKcal) * 100);
    }
  }

  return { photos: errors.length, medianPercentError: median(errors), leftOutItems };
}

export type KindAccuracyFigures = Readonly<{
  notFoodPhotos: number;
  rightlyAnswered: number;
  accuracy: number | null;
  foodPhotos: number;
  foodCalledNoFood: number;
  foodCalledNoFoodShare: number | null;
  foodCalledUnclear: number;
  foodCalledUnclearShare: number | null;
}>;

/** How the photos with no food and the unclear ones were answered, and how many food photos were called no food or unclear. */
export function gradeKindAccuracy(runs: readonly PhotoRun[]): KindAccuracyFigures {
  const notFood = runs.filter((run) => !isFoodPhoto(run));
  const food = runs.filter(isFoodPhoto);
  const rightlyAnswered = notFood.filter(({ photo, result }) => result.kind === photo.kind).length;
  const foodCalledNoFood = food.filter(({ result }) => result.kind === "no_food").length;
  const foodCalledUnclear = food.filter(({ result }) => result.kind === "unclear").length;

  return {
    notFoodPhotos: notFood.length,
    rightlyAnswered,
    accuracy: share(rightlyAnswered, notFood.length),
    foodPhotos: food.length,
    foodCalledNoFood,
    foodCalledNoFoodShare: share(foodCalledNoFood, food.length),
    foodCalledUnclear,
    foodCalledUnclearShare: share(foodCalledUnclear, food.length),
  };
}

export type FoodOutcomeFigures = Readonly<{
  foodPhotos: number;
  /** Food photos that gave no calorie error, for any reason, so a model that fails more cannot look better. */
  withoutCalorieFigure: number;
  failed: number;
  refused: number;
  timedOut: number;
  unclear: number;
}>;

/** How many food photos have no calorie figure, and how many were answered failed, refused, timed out or unclear. */
export function gradeFoodOutcomes(runs: readonly PhotoRun[]): FoodOutcomeFigures {
  const food = runs.filter(isFoodPhoto);
  const answered = (kind: PhotoReadResult["kind"]) =>
    food.filter(({ result }) => result.kind === kind).length;

  return {
    foodPhotos: food.length,
    withoutCalorieFigure: food.length - gradeCalorieError(runs).photos,
    failed: answered("failed"),
    refused: answered("refused"),
    timedOut: answered("timed_out"),
    unclear: answered("unclear"),
  };
}

export type CostFigures = Readonly<{
  photos: number;
  meanUsd: number | null;
  p90Usd: number | null;
  totalUsd: number;
}>;

const usdOf = (micros: number | null): number | null =>
  micros === null ? null : micros / MICROS_PER_USD;

/** USD per photo, both calls summed: the mean and the 90th percentile, and the total of the run. */
export function gradeCost(runs: readonly PhotoRun[]): CostFigures {
  const costs = runs.map(({ costUsdMicros }) => costUsdMicros);

  return {
    photos: runs.length,
    meanUsd: usdOf(mean(costs)),
    p90Usd: usdOf(percentile(costs, 0.9)),
    totalUsd: costs.reduce((total, cost) => total + cost, 0) / MICROS_PER_USD,
  };
}

export type LatencyFigures = Readonly<{
  p50Milliseconds: number | null;
  p95Milliseconds: number | null;
}>;

/** The wall time of the route call: the 50th and 95th percentiles. */
export function gradeLatency(runs: readonly PhotoRun[]): LatencyFigures {
  const times = runs.map(({ wallMilliseconds }) => wallMilliseconds);

  return { p50Milliseconds: percentile(times, 0.5), p95Milliseconds: percentile(times, 0.95) };
}

export type PhotoFigures = Readonly<{
  identification: IdentificationFigures;
  catalogue: CatalogueMatchFigures;
  portion: PortionErrorFigures;
  calories: CalorieErrorFigures;
  kinds: KindAccuracyFigures;
  foodOutcomes: FoodOutcomeFigures;
  cost: CostFigures;
  latency: LatencyFigures;
}>;

export const gradeAll = (runs: readonly PhotoRun[]): PhotoFigures => ({
  identification: gradeIdentification(runs),
  catalogue: gradeCatalogueMatch(runs),
  portion: gradePortionError(runs),
  calories: gradeCalorieError(runs),
  kinds: gradeKindAccuracy(runs),
  foodOutcomes: gradeFoodOutcomes(runs),
  cost: gradeCost(runs),
  latency: gradeLatency(runs),
});
