import type { PhotoReadItem } from "@keylow/core";

export type PhotoCaptureProps = {
  /** The photo found foods. The photo is already dropped. The screen is the caller's to close. */
  onFoods: (items: PhotoReadItem[]) => void;
  /** Search instead: from a result or from the permission screen that cannot be got past. */
  onSearchInstead: () => void;
  /** Back and Close. Any read in flight is stopped first. */
  onLeave: () => void;
};
