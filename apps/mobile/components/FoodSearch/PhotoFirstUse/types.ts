export type PhotoFirstUseProps = {
  open: boolean;
  /** Continue: the screen stores the mark and opens the photo screen. */
  onContinue: () => void;
  /** Not now, a swipe down, a tap on the dim and the Android back button: nothing is remembered. */
  onClose: () => void;
};
