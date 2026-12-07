import { useAssistantStatus } from "@keylow/api-client";
import { isAssistantStatusKnown, photoGateOf } from "@keylow/core";
import { useEffect, useState } from "react";

import type { PhotoGate } from "@keylow/core";

/**
 * How long the screen holds the camera back for the assistant's status. A status that does not answer is no
 * reason to keep a person from the camera, because the server's answer to the photo decides. Like the wait for
 * the camera's picture sizes it is a few seconds, a little longer than a status read takes on a good connection.
 */
export const ASSISTANT_STATUS_WAIT_MS = 3000;

/**
 * What the screen does before the camera: `checking` while the assistant's status is not known (the camera
 * area stays empty, so no camera flashes up before a board), then the camera or the board that stops a photo.
 * A status that cannot be read, or that does not answer in time, goes on to the camera. A later answer still
 * counts, so the gate follows the status for as long as the screen is open.
 */
export function useAssistantGate(isOnline: boolean): PhotoGate | { screen: "checking" } {
  const status = useAssistantStatus();
  const isKnown = isAssistantStatusKnown({
    isSuccess: status.isSuccess,
    isError: status.isError,
    failureCount: status.failureCount,
    isOnline,
  });
  const [hasWaitedLongEnough, setHasWaitedLongEnough] = useState(false);

  useEffect(() => {
    if (isKnown) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setHasWaitedLongEnough(true);
    }, ASSISTANT_STATUS_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [isKnown]);

  if (!isKnown && !hasWaitedLongEnough) {
    return { screen: "checking" };
  }
  return photoGateOf(status.data);
}
