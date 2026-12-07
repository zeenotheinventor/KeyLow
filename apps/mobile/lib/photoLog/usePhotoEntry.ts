import { useRouter } from "expo-router";
import { useCallback, useState } from "react";

import { readPhotoFirstUseSeen, writePhotoFirstUseSeen } from "./firstUseStore";
import { useCanOfferFoodPhoto } from "./useCanOfferFoodPhoto";

const PHOTO_PATH = "/foods/photo";

/**
 * The way in to the photo screen from Log food. The first press on this phone opens the first use notice, and
 * Continue stores the mark and opens the photo screen. Once the mark is stored the button opens the photo screen
 * directly. The mark is read at each press, so a press after Not now asks again.
 */
export function usePhotoEntry() {
  const router = useRouter();
  const canOffer = useCanOfferFoodPhoto();
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);

  const openCamera = useCallback(() => {
    void readPhotoFirstUseSeen().then((hasSeenNotice) => {
      if (hasSeenNotice) {
        router.push(PHOTO_PATH);
      } else {
        setIsNoticeOpen(true);
      }
    });
  }, [router]);

  const continueToCamera = useCallback(() => {
    void writePhotoFirstUseSeen().then(() => {
      setIsNoticeOpen(false);
      router.push(PHOTO_PATH);
    });
  }, [router]);

  const closeNotice = useCallback(() => {
    setIsNoticeOpen(false);
  }, []);

  return { canOffer, isNoticeOpen, openCamera, continueToCamera, closeNotice };
}
