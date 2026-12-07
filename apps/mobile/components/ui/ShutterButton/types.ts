export type ShutterButtonProps = {
  /** What the button does. It has no visible words, so this is its accessible name: the screen passes "Take photo". */
  label: string;
  /** Dims the button to 40 percent and stops it responding, with no motion. */
  disabled?: boolean;
  onPress?: (() => void) | undefined;
  /** Layout from the caller, such as alignment and margins. */
  className?: string;
};
