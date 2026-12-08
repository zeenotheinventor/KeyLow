import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { PhotoCapture } from "../../components/PhotoCapture";
import { readLogContext, useCloseFoodsSheet, withLogContext } from "../../lib/navigation";
import {
  requestPlateOpen,
  requestSearchFocus,
  useCanOfferFoodPhoto,
  usePhotoFirstUseSeen,
} from "../../lib/photoLog";
import { usePlate } from "../../lib/plate";

import type { PhotoReadItem } from "@keylow/core/photoLog";

/**
 * The photo of your food, pushed over Log food as the barcode scanner is. The screen is reached by the camera
 * button, and also by its link, `keylow://foods/photo`, so the route holds the button's gate itself: the
 * server's answer with the build's flag or a development build, and the first use notice continued past. With
 * either missing it sends the link to Log food, and the camera and its permission are never reached. While the
 * mark is being read nothing of the camera is drawn.
 * The foods of a photo go to the plate, which Log food opens as it comes back. Search instead goes back and asks
 * Log food to put the cursor in its search field.
 * The launcher above the tab bar pushes the screen with the day to log to, and with no Log food under it. A
 * screen with a day therefore ends by opening Log food for that day in its place, with the plate open or the
 * cursor in the search field, and leaving it closes the sheet, so the person is on the tab they started from.
 */
export default function PhotoRoute() {
  const router = useRouter();
  const plate = usePlate();
  const canOfferPhoto = useCanOfferFoodPhoto();
  const hasSeenFirstUse = usePhotoFirstUseSeen();
  const closeSheet = useCloseFoodsSheet();
  const { day, time } = useLocalSearchParams<{ day?: string; time?: string }>();
  // Only the launcher sends a day, so a screen with one has no Log food under it.
  const logContext = readLogContext({ day, time });
  const startedFromLauncher = logContext !== undefined;
  const logFoodHref = withLogContext("/foods", logContext);

  // Back to Log food, which is under the screen when the photo was started there, and opened in its place when not.
  function goToLogFood() {
    if (startedFromLauncher) {
      router.replace(logFoodHref);
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/foods");
    }
  }

  function leave() {
    if (startedFromLauncher) {
      closeSheet();
    } else {
      goToLogFood();
    }
  }

  function addFoodsToPlate(items: PhotoReadItem[]) {
    plate.addFromPhoto(items);
    if (startedFromLauncher) {
      requestPlateOpen();
    }
    goToLogFood();
  }

  function searchInstead() {
    requestSearchFocus();
    goToLogFood();
  }

  if (!canOfferPhoto || hasSeenFirstUse === false) {
    return <Redirect href={logFoodHref} />;
  }

  if (hasSeenFirstUse === undefined) {
    return null;
  }

  return <PhotoCapture onFoods={addFoodsToPlate} onLeave={leave} onSearchInstead={searchInstead} />;
}
