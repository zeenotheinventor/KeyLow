import AsyncStorage from "@react-native-async-storage/async-storage";

export const photoFirstUseStorageKey = "photoLog.firstUseSeen";

/**
 * Whether the first use notice of photo logging has been continued past on this device. A store that cannot be
 * read counts as not seen, so the notice shows again and is never skipped from a guess.
 */
export async function readPhotoFirstUseSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(photoFirstUseStorageKey)) === "true";
  } catch {
    return false;
  }
}

/** A mark that cannot be stored is not raised: the notice shows once more on the next press. */
export async function writePhotoFirstUseSeen(): Promise<void> {
  try {
    await AsyncStorage.setItem(photoFirstUseStorageKey, "true");
  } catch {
    // Nothing to do: the notice shows again, which is the safe side.
  }
}
