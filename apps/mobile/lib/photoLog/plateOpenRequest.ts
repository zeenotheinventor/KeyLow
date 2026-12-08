// A request travels in memory and not in a navigation parameter, so nothing of it is in a link or a history.
let isPlateOpenRequested = false;

/**
 * The photo screen's way of asking Log food to open the plate as it draws. A photo started from the launcher has
 * no Log food under it, so Log food is drawn after the photo has filled the plate, and the plate's own change
 * of count is already behind it.
 */
export function requestPlateOpen(): void {
  isPlateOpenRequested = true;
}

/** Takes the request, so one request opens the plate once. */
export function takePlateOpenRequest(): boolean {
  const wasRequested = isPlateOpenRequested;
  isPlateOpenRequested = false;

  return wasRequested;
}
