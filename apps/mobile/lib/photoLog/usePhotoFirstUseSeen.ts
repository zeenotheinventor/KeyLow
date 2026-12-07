import { useEffect, useState } from "react";

import { readPhotoFirstUseSeen } from "./firstUseStore";

/** Whether the first use notice has been continued past, or `undefined` while the mark is being read. */
export function usePhotoFirstUseSeen(): boolean | undefined {
  const [hasSeenNotice, setHasSeenNotice] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    void readPhotoFirstUseSeen().then(setHasSeenNotice);
  }, []);

  return hasSeenNotice;
}
