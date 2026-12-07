import { describe, expect, it } from "vitest";

import { drawLoadsOfB } from "../fixtures/redTeamTraining.ts";

const JUST_BELOW_ONE = 0.9999999;

describe("drawLoadsOfB", () => {
  it("should keep the first load above 600 kg when the random source gives its lowest value", () => {
    const [firstLoad] = drawLoadsOfB(() => 0);

    expect(firstLoad).toBeGreaterThan(600);
  });

  it("should keep the first load below 700 kg and the second below 900 kg when the random source gives its highest value", () => {
    const [firstLoad, secondLoad] = drawLoadsOfB(() => JUST_BELOW_ONE);

    expect(firstLoad).toBeLessThan(700);
    expect(secondLoad).toBeLessThan(900);
  });

  it("should keep the second load at 800 kg or more", () => {
    const [, secondLoad] = drawLoadsOfB(() => 0);

    expect(secondLoad).toBeGreaterThanOrEqual(800);
  });
});
