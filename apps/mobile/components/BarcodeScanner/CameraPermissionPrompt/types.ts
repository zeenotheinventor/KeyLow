/** The words of the prompt where they are not the barcode scanner's: its title, its explanation and its main button. */
export type CameraPermissionPromptWords = {
  title: string;
  body: string;
  action: string;
};

export type CameraPermissionPromptProps = {
  /** False once the system will not show its prompt again, which leaves the settings app. */
  canAskAgain: boolean;
  onAllowCamera: () => void;
  onOpenSettings: () => void;
  /** Left out, the prompt speaks of barcodes, as the scanner's does. */
  words?: CameraPermissionPromptWords | undefined;
  /** A quiet button under the main one, such as the photo screen's Search instead. Left out, there is none. */
  secondaryAction?: { label: string; onPress: () => void } | undefined;
};
