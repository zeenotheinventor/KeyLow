import { useIsFocused } from "expo-router";
import { useEffect } from "react";

import type { RefObject } from "react";
import type { TextInput } from "react-native";

// A request travels in memory and not in a navigation parameter, so nothing of it is in a link or a history.
let isSearchFocusRequested = false;

/** The photo screen's Search instead: asks Log food to put the cursor in its search field when it is in front again. */
export function requestSearchFocus(): void {
  isSearchFocusRequested = true;
}

/** Takes the request, so one request moves the cursor once. */
export function takeSearchFocusRequest(): boolean {
  const wasRequested = isSearchFocusRequested;
  isSearchFocusRequested = false;

  return wasRequested;
}

/** Moves the cursor into the field when a request is waiting and the screen is the one in front. */
export function useFocusSearchWhenRequested(fieldRef: RefObject<TextInput | null>): void {
  const isFocused = useIsFocused();

  useEffect(() => {
    if (isFocused && takeSearchFocusRequest()) {
      fieldRef.current?.focus();
    }
  }, [isFocused, fieldRef]);
}
