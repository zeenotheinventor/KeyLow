import { describe, expect, it } from "vitest";

import {
  gradeCalorieError,
  gradeCatalogueMatch,
  gradeCost,
  gradeFoodOutcomes,
  gradeIdentification,
  gradeKindAccuracy,
  gradeLatency,
  gradePortionError,
} from "../../src/photoEval/graders.ts";

import type { PhotoRun } from "../../src/photoEval/graders.ts";
import type { ManifestItem, ManifestPhoto } from "../../src/photoEval/manifest.ts";
import type { PhotoReadItem, PhotoReadResult } from "@keylow/core";

// Every food here is made up. The expected numbers are worked out by hand beside each example.

const item = (
  name: string,
  grams: number,
  { aliases = [], visible = true }: { aliases?: string[]; visible?: boolean } = {},
): ManifestItem => ({ name, aliases, grams, visible });

const matched = (
  words: string,
  grams: number,
  { kcal, basis = "per_100g" }: { kcal: number; basis?: "per_100g" | "per_100ml" | "per_portion" },
): PhotoReadItem => ({
  status: "matched",
  words,
  grams,
  food: {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Made-up food",
    basis,
    density_g_per_ml: null,
    kcal,
    protein_g: 0,
    fat_g: 0,
    carbs_g: 0,
    fibre_g: 0,
    source: "user",
    source_ref: null,
    food_group: null,
  },
  portions: [],
});

const notFound = (words: string, grams: number): PhotoReadItem => ({
  status: "not_found",
  words,
  grams,
});

const run = (
  file: string,
  kind: ManifestPhoto["kind"],
  items: ManifestItem[],
  result: PhotoReadResult,
  { wallMilliseconds = 1000, costUsdMicros = 10_000 } = {},
): PhotoRun => ({ photo: { file, kind, items }, result, wallMilliseconds, costUsdMicros });

const foods = (items: PhotoReadItem[]): PhotoReadResult => ({ kind: "foods", items });

// Photo A has three foods on the plate. Rice is named by an alias ("plain rice"), beans by the reverse
// (the proposed words "beans" sit inside the weighed name "test beans"), and the oil cannot be seen.
const photoA = run(
  "photos/a.jpg",
  "food",
  [
    item("Test rice", 200, { aliases: ["plain rice"] }),
    item("Test beans", 100),
    item("Test oil", 10, { visible: false }),
  ],
  foods([
    matched("Plain rice, boiled", 150, { kcal: 130 }),
    matched("beans", 120, { kcal: 80 }),
    notFound("mystery sauce", 30),
  ]),
);
// Photo B is a food photo with one visible food that the model called no food.
const photoB = run("photos/b.jpg", "food", [item("Test egg", 50)], { kind: "no_food" });
// Photo C has no food and was answered so. Photo D is unclear and was answered with a food.
const photoC = run("photos/c.jpg", "no_food", [], { kind: "no_food" });
const photoD = run(
  "photos/d.jpg",
  "unclear",
  [],
  foods([matched("test rice", 100, { kcal: 130 })]),
);
const allPhotos = [photoA, photoB, photoC, photoD];

describe("gradeIdentification", () => {
  it("should count recall over visible items and precision over proposals, by alias and by the reverse", () => {
    // Visible: rice, beans (photo A) and egg (photo B) is 3. Identified: rice, beans is 2, so recall is 2 / 3.
    // Proposals on food photos: 3 in A and none in B. Right: 2, so precision is 2 / 3. The oil is not visible.
    expect(gradeIdentification(allPhotos)).toStrictEqual({
      visibleItems: 3,
      identifiedItems: 2,
      proposedItems: 3,
      rightProposals: 2,
      recall: 2 / 3,
      precision: 2 / 3,
    });
  });

  it("should not count a proposal that names an item nobody can see as wrong", () => {
    const photo = run(
      "photos/e.jpg",
      "food",
      [item("Test rice", 100), item("Test oil", 10, { visible: false })],
      foods([matched("test rice", 100, { kcal: 1 }), matched("test oil", 10, { kcal: 1 })]),
    );

    expect(gradeIdentification([photo])).toMatchObject({ rightProposals: 1, proposedItems: 1 });
  });

  it("should use one proposal for one item only", () => {
    const photo = run(
      "photos/e.jpg",
      "food",
      [item("Test rice", 100), item("Test rice", 100)],
      foods([matched("test rice", 100, { kcal: 1 })]),
    );

    expect(gradeIdentification([photo])).toMatchObject({ identifiedItems: 1, visibleItems: 2 });
  });

  it("should give no recall or precision when there is nothing to divide by", () => {
    const empty = run("photos/f.jpg", "food", [item("Test rice", 100)], foods([]));

    expect(gradeIdentification([empty])).toMatchObject({ recall: 0, precision: null });
    expect(gradeIdentification([photoC])).toMatchObject({ recall: null, precision: null });
  });

  it("should never let an empty alias match everything", () => {
    const photo = run(
      "photos/g.jpg",
      "food",
      [item("Test rice", 100, { aliases: [""] })],
      foods([matched("test beans", 100, { kcal: 1 })]),
    );

    expect(gradeIdentification([photo])).toMatchObject({ identifiedItems: 0 });
  });
});

describe("gradeCatalogueMatch", () => {
  it("should be the share of proposed items that came back matched, over every photo", () => {
    // Photo A: 2 matched of 3. Photo D: 1 matched of 1. So 3 of 4.
    expect(gradeCatalogueMatch(allPhotos)).toStrictEqual({
      proposedItems: 4,
      matched: 3,
      rate: 0.75,
    });
  });

  it("should be null with no proposal", () => {
    expect(gradeCatalogueMatch([photoB])).toStrictEqual({
      proposedItems: 0,
      matched: 0,
      rate: null,
    });
  });
});

describe("gradePortionError", () => {
  it("should work out the percent error of each identified pair", () => {
    // Rice: |150 - 200| / 200 is 25 percent. Beans: |120 - 100| / 100 is 20 percent.
    // Median and mean are both 22.5, and both are within 25 percent.
    expect(gradePortionError(allPhotos)).toStrictEqual({
      pairs: 2,
      medianPercentError: 22.5,
      meanPercentError: 22.5,
      shareWithin25Percent: 1,
    });
  });

  it("should take the middle one for an odd count and count only those within 25 percent", () => {
    // Errors 10, 40 and 90 percent: the median is 40, the mean is 46.67, and 1 of 3 is within 25.
    const photo = run(
      "photos/h.jpg",
      "food",
      [item("Test rice", 100), item("Test beans", 100), item("Test peas", 100)],
      foods([
        matched("test rice", 110, { kcal: 1 }),
        matched("test beans", 60, { kcal: 1 }),
        notFound("test peas", 190),
      ]),
    );

    const figures = gradePortionError([photo]);

    expect(figures.medianPercentError).toBe(40);
    expect(figures.meanPercentError).toBeCloseTo(46.6667, 4);
    expect(figures.shareWithin25Percent).toBeCloseTo(1 / 3, 10);
  });

  it("should be null with no identified pair", () => {
    expect(gradePortionError([photoB, photoC])).toStrictEqual({
      pairs: 0,
      medianPercentError: null,
      meanPercentError: null,
      shareWithin25Percent: null,
    });
  });
});

describe("gradeCalorieError", () => {
  it("should compare the matched foods at the proposed grams with the same foods at the weighed grams", () => {
    // Photo A. Rice at 150 g is 195 kcal against 260 kcal at 200 g. Beans at 120 g is 96 against 80.
    // Together 291 against 340, so the error is 49 / 340, which is 14.4118 percent.
    // The oil has no matched food, so it is left out of both sides and counted. Photo B has no pair at all,
    // so it gives no error, and its egg is left out and counted too.
    const figures = gradeCalorieError(allPhotos);

    expect(figures.photos).toBe(1);
    expect(figures.medianPercentError).toBeCloseTo(14.411764705882, 9);
    expect(figures.leftOutItems).toBe(2);
  });

  it("should take the median of the photos", () => {
    const over = (proposed: number) =>
      run(
        "photos/i.jpg",
        "food",
        [item("Test rice", 100)],
        foods([matched("test rice", proposed, { kcal: 100 })]),
      );

    // Errors of 10, 50 and 20 percent: the median is 20. With a fourth at 30, the middle two give 25.
    expect(gradeCalorieError([over(110), over(150), over(80)]).medianPercentError).toBeCloseTo(
      20,
      10,
    );
    expect(
      gradeCalorieError([over(110), over(150), over(80), over(130)]).medianPercentError,
    ).toBeCloseTo(25, 10);
  });

  it("should work a drink stored per 100 ml in millilitres, one gram to the millilitre", () => {
    const photo = run(
      "photos/j.jpg",
      "food",
      [item("Test juice", 200)],
      foods([matched("test juice", 300, { kcal: 40, basis: "per_100ml" })]),
    );

    // 300 ml at 40 kcal per 100 ml is 120 kcal. 200 ml is 80 kcal. The error is 40 / 80, which is 50 percent.
    expect(gradeCalorieError([photo]).medianPercentError).toBeCloseTo(50, 10);
  });

  it("should leave out a food stored per portion, which has no weight to compare", () => {
    const photo = run(
      "photos/k.jpg",
      "food",
      [item("Test bar", 40)],
      foods([matched("test bar", 40, { kcal: 200, basis: "per_portion" })]),
    );

    expect(gradeCalorieError([photo])).toStrictEqual({
      photos: 0,
      medianPercentError: null,
      leftOutItems: 1,
    });
  });

  it("should give an empty proposal no error", () => {
    expect(gradeCalorieError([photoB])).toStrictEqual({
      photos: 0,
      medianPercentError: null,
      leftOutItems: 1,
    });
  });
});

describe("gradeKindAccuracy", () => {
  it("should count the photos with no food or unclear answered with that kind, and food called no food", () => {
    // Photo C was answered no_food, which is right. Photo D (unclear) was answered with a food, which is not.
    // Photo B is 1 of the 2 food photos and was called no food.
    expect(gradeKindAccuracy(allPhotos)).toStrictEqual({
      notFoodPhotos: 2,
      rightlyAnswered: 1,
      accuracy: 0.5,
      foodPhotos: 2,
      foodCalledNoFood: 1,
      foodCalledNoFoodShare: 0.5,
      foodCalledUnclear: 0,
      foodCalledUnclearShare: 0,
    });
  });

  it("should count the food photos called unclear as well as those called no food", () => {
    const calledUnclear = run("photos/n.jpg", "food", [item("Test rice", 100)], {
      kind: "unclear",
    });

    expect(gradeKindAccuracy([photoA, photoB, calledUnclear])).toMatchObject({
      foodPhotos: 3,
      foodCalledNoFood: 1,
      foodCalledUnclear: 1,
      foodCalledUnclearShare: 1 / 3,
    });
  });

  it("should be null when there is no photo of that kind", () => {
    expect(gradeKindAccuracy([photoA])).toMatchObject({ accuracy: null });
    expect(gradeKindAccuracy([photoC])).toMatchObject({
      foodCalledNoFoodShare: null,
      foodCalledUnclearShare: null,
    });
  });
});

describe("gradeCost", () => {
  it("should give the mean and the nearest rank 90th percentile in dollars", () => {
    const photos = [10_000, 20_000, 30_000, 40_000].map((costUsdMicros) =>
      run("photos/l.jpg", "food", [], foods([]), { costUsdMicros }),
    );

    // Mean 25,000 micros is 0.025. Rank ceil(0.9 * 4) is 4, so the 90th percentile is the fourth, 0.04.
    const figures = gradeCost(photos);

    expect(figures.meanUsd).toBeCloseTo(0.025, 10);
    expect(figures.p90Usd).toBeCloseTo(0.04, 10);
    expect(figures.totalUsd).toBeCloseTo(0.1, 10);
  });

  it("should be null with no photo", () => {
    expect(gradeCost([])).toStrictEqual({ photos: 0, meanUsd: null, p90Usd: null, totalUsd: 0 });
  });
});

describe("gradeLatency", () => {
  it("should give the nearest rank 50th and 95th percentiles", () => {
    const photos = [4000, 1000, 3000, 2000].map((wallMilliseconds) =>
      run("photos/m.jpg", "food", [], foods([]), { wallMilliseconds }),
    );

    // Rank ceil(0.5 * 4) is 2, so 2,000. Rank ceil(0.95 * 4) is 4, so 4,000.
    expect(gradeLatency(photos)).toStrictEqual({ p50Milliseconds: 2000, p95Milliseconds: 4000 });
  });

  it("should be null with no photo", () => {
    expect(gradeLatency([])).toStrictEqual({ p50Milliseconds: null, p95Milliseconds: null });
  });
});

describe("gradeFoodOutcomes", () => {
  const answered = (kind: "failed" | "refused" | "timed_out" | "unclear") =>
    run("photos/o.jpg", "food", [item("Test rice", 100)], { kind });

  it("should count the food photos with no calorie figure and the answers that were not food", () => {
    // Photo A gives a calorie figure. Photo B was called no food, so it gives none. Then one each of the others.
    const figures = gradeFoodOutcomes([
      photoA,
      photoB,
      answered("failed"),
      answered("failed"),
      answered("refused"),
      answered("timed_out"),
      answered("unclear"),
      photoC,
    ]);

    expect(figures).toStrictEqual({
      foodPhotos: 7,
      withoutCalorieFigure: 6,
      failed: 2,
      refused: 1,
      timedOut: 1,
      unclear: 1,
    });
  });

  it("should not count answers on photos that are not food", () => {
    const notFoodFailed = run("photos/p.jpg", "no_food", [], { kind: "failed" });

    expect(gradeFoodOutcomes([notFoodFailed])).toStrictEqual({
      foodPhotos: 0,
      withoutCalorieFigure: 0,
      failed: 0,
      refused: 0,
      timedOut: 0,
      unclear: 0,
    });
  });
});

describe("naming by whole words", () => {
  const identified = (weighedName: string, proposedWords: string, aliases: string[] = []) =>
    gradeIdentification([
      run(
        "photos/q.jpg",
        "food",
        [item(weighedName, 100, { aliases })],
        foods([notFound(proposedWords, 100)]),
      ),
    ]).identifiedItems;

  it.each([
    ["rice", "fried rice"],
    ["rice", "Rice, boiled"],
    ["rice", "rice"],
    ["Test rice", "boiled test rice with peas"],
  ])("should match %j with %j, a run of whole words", (weighedName, proposedWords) => {
    expect(identified(weighedName, proposedWords)).toBe(1);
  });

  it.each([
    ["rice", "licorice allsorts"],
    ["egg", "eggplant"],
    ["ham", "hamburger"],
    ["test rice", "test ricecake"],
    ["rice cake", "rice and cake"],
  ])("should not match %j with %j, which only share letters", (weighedName, proposedWords) => {
    expect(identified(weighedName, proposedWords)).toBe(0);
  });

  it("should not match an alias that is only part of a longer word", () => {
    expect(identified("Test soup", "eggplant", ["egg"])).toBe(0);
  });

  it("should leave a plural to an alias, because it folds none", () => {
    expect(identified("egg", "eggs")).toBe(0);
    expect(identified("egg", "eggs", ["eggs"])).toBe(1);
  });

  it("should match the reverse too, a proposal that is a whole run inside the weighed name", () => {
    expect(identified("Test beans", "beans")).toBe(1);
    expect(identified("Test beans", "bean")).toBe(0);
  });

  it("should fold punctuation and case", () => {
    expect(identified("Test rice", "TEST-RICE (boiled)")).toBe(1);
  });
});

describe("the most specific match wins", () => {
  const ricePair = (weighed: ManifestItem[], proposed: PhotoReadItem[]) =>
    gradePortionError([run("photos/r.jpg", "food", weighed, foods(proposed))]);

  it("should give the proposal to the longer name, whichever the manifest lists first", () => {
    // "fried rice" is 200 g and was proposed at 190 g. The plain rice is heavier at 300 g, and nobody proposed it.
    const plain = item("rice", 300);
    const fried = item("fried rice", 200);
    const proposals = [notFound("fried rice", 190)];

    // 190 against 200 is 5 percent. Had the plain rice taken the proposal, the error would be 36.7 percent.
    expect(ricePair([plain, fried], proposals).medianPercentError).toBe(5);
    expect(ricePair([fried, plain], proposals).medianPercentError).toBe(5);
  });

  it("should give an item the longer of two proposals that fit it, whichever is listed first", () => {
    const weighed = [item("fried rice", 200)];
    const plain = notFound("rice", 400);
    const fried = notFound("fried rice", 190);

    expect(ricePair(weighed, [plain, fried]).medianPercentError).toBe(5);
    expect(ricePair(weighed, [fried, plain]).medianPercentError).toBe(5);
  });

  it("should let an alias be the longest name of an item", () => {
    const weighed = [item("rice", 300), item("Test grain", 200, { aliases: ["fried rice"] })];

    expect(ricePair(weighed, [notFound("fried rice", 190)]).medianPercentError).toBe(5);
  });

  it("should give a visible item a proposal that a hidden one fits equally, whichever is listed first", () => {
    // Both are "test rice". The hidden one is heavier and listed first, so only the visible-first rule gives
    // the proposal to the visible one, which is the only one that counts.
    const hidden = item("test rice", 300, { visible: false });
    const seen = item("test rice", 100);
    const proposals = [notFound("test rice", 100)];

    expect(
      gradeIdentification([run("photos/s.jpg", "food", [hidden, seen], foods(proposals))]),
    ).toMatchObject({
      identifiedItems: 1,
      proposedItems: 1,
    });
    expect(
      gradeIdentification([run("photos/s.jpg", "food", [seen, hidden], foods(proposals))]),
    ).toMatchObject({
      identifiedItems: 1,
      proposedItems: 1,
    });
  });

  it("should not let the manifest order change the figures of identical items", () => {
    const first = item("test rice", 100);
    const second = item("test rice", 200);
    const proposals = [notFound("test rice", 90), notFound("test rice", 190)];

    expect(ricePair([first, second], proposals)).toStrictEqual(
      ricePair([second, first], proposals),
    );
  });
});
