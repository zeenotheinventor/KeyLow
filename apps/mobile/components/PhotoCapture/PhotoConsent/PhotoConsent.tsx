import { useSetAssistantConsent } from "@keylow/api-client";
import { SAVE_FAILED_BANNER } from "@keylow/core/copy";

import { useIsOnline } from "../../../lib/connectivity";
import { useToast } from "../../ui";
import { ConsentNeeded } from "../ConsentNeeded";

import type { PhotoConsentProps } from "./types";

/**
 * The consent board with its work wired in, as the assistant sheet wires its card: Turn on writes the
 * consent through `useSetAssistantConsent`, a refusal says so in a toast and leaves the card where it is,
 * and the card's busy and offline looks are its own. Kept apart from the board so a story can draw the
 * board with no network.
 */
export function PhotoConsent({ onTurnedOn, onNotNow }: PhotoConsentProps) {
  const isOnline = useIsOnline();
  const setConsent = useSetAssistantConsent();
  const toast = useToast();

  function turnOn() {
    setConsent.mutate(
      { on: true },
      {
        onSuccess: onTurnedOn,
        onError: () => {
          toast.show({ message: SAVE_FAILED_BANNER, tone: "danger", icon: "CircleAlert" });
        },
      },
    );
  }

  return (
    <ConsentNeeded
      isOnline={isOnline}
      isTurningOn={setConsent.isPending}
      onNotNow={onNotNow}
      onTurnOn={turnOn}
    />
  );
}
