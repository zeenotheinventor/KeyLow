import { Redirect, useRouter } from "expo-router";

import { PhotoCapture } from "../../components/PhotoCapture";
import { requestSearchFocus, useCanOfferFoodPhoto, usePhotoFirstUseSeen } from "../../lib/photoLog";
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
 */
export default function PhotoRoute() {
  const router = useRouter();
  const plate = usePlate();
  const canOfferPhoto = useCanOfferFoodPhoto();
  const hasSeenFirstUse = usePhotoFirstUseSeen();

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/foods");
    }
  }

  function addFoodsToPlate(items: PhotoReadItem[]) {
    plate.addFromPhoto(items);
    goBack();
  }

  function searchInstead() {
    requestSearchFocus();
    goBack();
  }

  if (!canOfferPhoto || hasSeenFirstUse === false) {
    return <Redirect href="/foods" />;
  }

  if (hasSeenFirstUse === undefined) {
    return null;
  }

  return (
    <PhotoCapture onFoods={addFoodsToPlate} onLeave={goBack} onSearchInstead={searchInstead} />
  );
}
