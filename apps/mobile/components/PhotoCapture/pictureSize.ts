import { choosePhotoPictureSize } from "@keylow/core";

import type { CameraView } from "expo-camera";

/** How long the screen waits for the camera's picture sizes before it lets the shutter work with no size chosen. */
export const PICTURE_SIZES_WAIT_MS = 2000;

/**
 * The picture size the contract chooses from what the camera lists, or undefined (the camera's own default) when
 * it lists none, cannot be asked, rejects, or does not answer within `PICTURE_SIZES_WAIT_MS`. It never rejects.
 */
export function choosePictureSizeWithinBound(
  camera: CameraView | null,
): Promise<string | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(undefined);
    }, PICTURE_SIZES_WAIT_MS);
    const settle = (size: string | undefined) => {
      clearTimeout(timer);
      resolve(size);
    };
    // An async wrapper, so a camera that throws at once is a rejection like any other.
    (async () => (await camera?.getAvailablePictureSizesAsync()) ?? [])().then(
      (sizes) => {
        settle(choosePhotoPictureSize(sizes));
      },
      () => {
        settle(undefined);
      },
    );
  });
}
