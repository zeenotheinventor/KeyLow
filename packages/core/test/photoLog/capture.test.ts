import { describe, expect, it } from "vitest";

import { canOfferFoodPhoto } from "../../src/photoLog";

describe("canOfferFoodPhoto", () => {
  it.each([
    { serverSaysOn: false, buildCarriesCapture: false, isDevelopmentBuild: false, offered: false },
    { serverSaysOn: false, buildCarriesCapture: false, isDevelopmentBuild: true, offered: false },
    { serverSaysOn: false, buildCarriesCapture: true, isDevelopmentBuild: false, offered: false },
    { serverSaysOn: false, buildCarriesCapture: true, isDevelopmentBuild: true, offered: false },
    { serverSaysOn: true, buildCarriesCapture: false, isDevelopmentBuild: false, offered: false },
    { serverSaysOn: true, buildCarriesCapture: false, isDevelopmentBuild: true, offered: true },
    { serverSaysOn: true, buildCarriesCapture: true, isDevelopmentBuild: false, offered: true },
    { serverSaysOn: true, buildCarriesCapture: true, isDevelopmentBuild: true, offered: true },
  ])(
    "should be $offered when the server says on is $serverSaysOn, the build carries capture is $buildCarriesCapture and it is a development build is $isDevelopmentBuild",
    ({ offered, ...inputs }) => {
      expect(canOfferFoodPhoto(inputs)).toBe(offered);
    },
  );
});
