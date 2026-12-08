import { usePhotoLogAvailable } from "@keylow/api-client";
import { canOfferFoodPhoto } from "@keylow/core/photoLog";
import Constants from "expo-constants";

import type { DiaryReadOptions } from "@keylow/api-client";

/**
 * Whether Log food may offer a photo of food, and the photo screen may open: the server's answer, with the build's
 * flag or a development build. Nothing here turns photo logging on. A build carries the flag only when its Expo
 * config says so, and the server's answer is what production waits for. The tabs ask before the Terms are
 * accepted, so they pass `enabled: false` then and the server is not asked.
 */
export function useCanOfferFoodPhoto(options?: DiaryReadOptions): boolean {
  const serverSaysOn = usePhotoLogAvailable(options);

  return canOfferFoodPhoto({
    serverSaysOn,
    buildCarriesCapture: Constants.expoConfig?.extra?.photoCapture === true,
    isDevelopmentBuild: __DEV__,
  });
}
