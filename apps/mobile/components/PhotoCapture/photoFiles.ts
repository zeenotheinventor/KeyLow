import { Directory, File, Paths } from "expo-file-system";

/**
 * The folder under the app's cache directory that expo-camera writes every picture to, on both platforms:
 * `DIRECTORY_NAME = "Camera"` in `ResolveTakenPicture.kt` and `in: "Camera"` in `CameraPhotoCapture.swift`
 * and `ExpoCameraUtils.saveImage` (expo-camera 57.0.6). Only expo-camera writes there, so emptying it
 * never touches anything else the app keeps in its cache.
 */
export const CAMERA_CACHE_FOLDER = "Camera";

/**
 * Deletes the file `takePictureAsync` wrote. A file that cannot be deleted is left for `emptyCameraCache`, which
 * runs when the screen opens and when it closes, so a failure here never stops the read or shows the person anything.
 */
export function deleteTakenPicture(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // Nothing to tell the person, and nothing to log: the folder is emptied on the next mount and unmount.
  }
}

/** Empties the camera's cache folder, and only that folder, so no picture outlives the screen even after a crash. */
export function emptyCameraCache(): void {
  try {
    const folder = new Directory(Paths.cache, CAMERA_CACHE_FOLDER);
    if (!folder.exists) {
      return;
    }
    for (const entry of folder.list()) {
      try {
        entry.delete();
      } catch {
        // One entry that will not go must not leave the rest behind.
      }
    }
  } catch {
    // The folder is not there to empty, or the file system would not list it.
  }
}
