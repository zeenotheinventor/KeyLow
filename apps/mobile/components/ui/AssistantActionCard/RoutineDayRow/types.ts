import type { AssistantActionCardDay } from "../types";

export type RoutineDayRowProps = {
  day: AssistantActionCardDay;
  /** Defaults to `accordion`, a row that opens and closes. The `open` layout is always open and has nothing to press. */
  layout?: "accordion" | "open" | undefined;
  /** Accordion only: whether the day's exercises are showing. The card holds it, so one day is open at a time. */
  isOpen?: boolean | undefined;
  /** Accordion only: shows or hides the day's exercises. */
  onPress?: (() => void) | undefined;
};
