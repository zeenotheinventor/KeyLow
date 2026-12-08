import type { usePhotoEntry } from "./usePhotoEntry";

/** What `usePhotoEntry` gives a screen that offers the camera: whether to, the notice's state, and how to open the photo screen. */
export type PhotoEntry = ReturnType<typeof usePhotoEntry>;
