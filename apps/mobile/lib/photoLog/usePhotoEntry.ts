import { useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { readPhotoFirstUseSeen, writePhotoFirstUseSeen } from "./firstUseStore";
import { useCanOfferFoodPhoto } from "./useCanOfferFoodPhoto";
import { withLogContext } from "../navigation";

import type { DiaryReadOptions } from "@keylow/api-client";

const PHOTO_PATH = "/foods/photo";

/**
 * The way in to the photo screen, from Log food's camera button and from the launcher above the tab bar. The
 * first press on this phone opens the first use notice, and Continue stores the mark and opens the photo screen.
 * Once the mark is stored the button opens the photo screen directly. The mark is read at each press, so a press
 * after Not now asks again. From the launcher the press carries the day to log to, so the photo screen knows
 * Log food is not under it, and the notice keeps that day for Continue.
 */
export function usePhotoEntry(options?: DiaryReadOptions) {
  const router = useRouter();
  const canOffer = useCanOfferFoodPhoto(options);
  const [isNoticeOpen, setIsNoticeOpen] = useState(false);
  // Where Continue goes, which is where the press that opened the notice was going.
  const pendingPathRef = useRef(PHOTO_PATH);

  const openPhotoScreen = useCallback(
    (path: string) => {
      void readPhotoFirstUseSeen().then((hasSeenNotice) => {
        if (hasSeenNotice) {
          router.push(path);
        } else {
          pendingPathRef.current = path;
          setIsNoticeOpen(true);
        }
      });
    },
    [router],
  );

  const openCamera = useCallback(() => {
    openPhotoScreen(PHOTO_PATH);
  }, [openPhotoScreen]);

  const openCameraForDay = useCallback(
    (day: string) => {
      openPhotoScreen(withLogContext(PHOTO_PATH, { day }));
    },
    [openPhotoScreen],
  );

  const continueToCamera = useCallback(() => {
    void writePhotoFirstUseSeen().then(() => {
      setIsNoticeOpen(false);
      router.push(pendingPathRef.current);
    });
  }, [router]);

  const closeNotice = useCallback(() => {
    setIsNoticeOpen(false);
  }, []);

  return { canOffer, isNoticeOpen, openCamera, openCameraForDay, continueToCamera, closeNotice };
}
