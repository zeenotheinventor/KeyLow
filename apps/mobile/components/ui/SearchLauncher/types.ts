export type SearchLauncherProps = {
  /** What the bar says and its accessible name, such as "Search for a food". */
  label: string;
  /** The barcode control's accessible name, such as "Scan barcode". */
  scanLabel: string;
  /** Opens the search sheet. */
  onPress: () => void;
  /** Opens the scanner. */
  onScanPress: () => void;
  /** The camera control's accessible name. The control is drawn, before the barcode control, only when this and `onCameraPress` are both given. */
  cameraLabel?: string | undefined;
  /** What the camera control does. */
  onCameraPress?: (() => void) | undefined;
  /** Dims the bar to half and stops every control responding, such as while offline. Defaults to false. */
  disabled?: boolean | undefined;
};
