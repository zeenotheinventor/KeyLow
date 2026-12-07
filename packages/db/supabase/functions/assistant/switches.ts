// The function secrets that switch a feature on: `ASSISTANT_KITCHEN` (ADR 0006, Amendment 5) and
// `ASSISTANT_PHOTO` (Amendment 9). Unset, empty or anything but 1 or true is off, so a typo never surfaces
// a feature whose screens have not reached phones.
export function isSwitchOn(value: string | undefined): boolean {
  const word = value?.trim().toLowerCase();
  return word === "1" || word === "true";
}
