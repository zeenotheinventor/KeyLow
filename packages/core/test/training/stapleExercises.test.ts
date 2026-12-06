import { describe, expect, it } from "vitest";

import { CURATED_LIBRARY } from "./curatedLibrary";
import { STAPLE_TIERS_V1 } from "../../src/training";

/*
 * The staple tiers of KEY-1159 are keyed by the import key of an exercise, so a typo or a renamed import
 * would leave a tier that matches nothing. This reads the curated file production holds and fails the
 * build when a key is not in it.
 */

describe("STAPLE_TIERS_V1", () => {
  const curatedSourceRefs = new Set(CURATED_LIBRARY.map(({ source_ref }) => source_ref));

  it("should name only exercises of the curated library", () => {
    const missing = Object.keys(STAPLE_TIERS_V1).filter(
      (sourceRef) => !curatedSourceRefs.has(sourceRef),
    );

    expect(missing).toStrictEqual([]);
  });

  it("should give every exercise tier 1 or tier 2", () => {
    expect(new Set(Object.values(STAPLE_TIERS_V1))).toStrictEqual(new Set([1, 2]));
  });

  it("should rank exercises that exist for every piece of equipment of a home gym", () => {
    const equipmentOfTier = new Set(
      CURATED_LIBRARY.filter(({ source_ref }) => source_ref in STAPLE_TIERS_V1).map(
        ({ equipment }) => equipment,
      ),
    );

    expect(equipmentOfTier).toContain("dumbbell");
    expect(equipmentOfTier).toContain("bodyweight");
    expect(equipmentOfTier).toContain("band");
  });

  it.each([
    "Bench_Press_-_With_Bands",
    "Shoulder_Press_-_With_Bands",
    "Lateral_Raise_-_With_Bands",
    "Squats_-_With_Bands",
  ])("should rank the band version %s below its free weight twin, in tier 2", (sourceRef) => {
    expect(STAPLE_TIERS_V1[sourceRef]).toBe(2);
  });

  it("should keep Band_Pull_Apart in tier 1, the home rear delt staple", () => {
    expect(STAPLE_TIERS_V1["Band_Pull_Apart"]).toBe(1);
  });
});
