import { useIsFocused } from "expo-router";
import { useEffect, useRef } from "react";

import { usePlate } from "../../../../lib/plate";

import type { PlateOpensAfterPhotoProps } from "./types";

/**
 * Draws nothing. It asks for the plate to be opened when a photo has filled it since the search last looked,
 * and only while the search is the screen in front: the photo screen is popped over the search after it has
 * filled the plate, so the plate opens as the search comes back. It never asks on the first render, whatever
 * the plate holds, and asks once for each photo.
 */
export function PlateOpensAfterPhoto({ onOpen }: PlateOpensAfterPhotoProps) {
  const { photoAddCount } = usePlate();
  const isFocused = useIsFocused();
  const seenPhotoAddCount = useRef(photoAddCount);

  useEffect(() => {
    if (isFocused && photoAddCount !== seenPhotoAddCount.current) {
      seenPhotoAddCount.current = photoAddCount;
      onOpen();
    }
  }, [photoAddCount, isFocused, onOpen]);

  return null;
}
