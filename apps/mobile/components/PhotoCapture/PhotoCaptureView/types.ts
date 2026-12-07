import type { PhotoNoticeScreen, PhotoNoticeWords, PhotoResultScreen } from "@keylow/core";
import type { ReactNode } from "react";

/**
 * Every state of the photo screen, as the boards of `docs/canvas/photo-log` name them. `checking` is the
 * moment before the app knows the camera's permission, which has no board: the header alone.
 */
export type PhotoCaptureScreen =
  | "checking"
  | "capture"
  | "permission-ask"
  | "permission-denied"
  | "reading"
  | PhotoResultScreen
  | PhotoNoticeScreen["screen"];

export type PhotoCaptureViewProps = {
  screen: PhotoCaptureScreen;
  /** The live camera, drawn to fill the Camera view of `capture`. Left out, that view is the empty camera colour. */
  camera?: ReactNode;
  /** The photo as standard base64, shown still and dimmed on `reading`. Left out, there is no still. */
  photoBase64?: string | undefined;
  /**
   * The words of day limit, resting, switched off and plus: the title, then the lead line and the assistant's own
   * words. They are the caller's because the day limit's time is worded in the person's time zone.
   */
  assistantWords?: PhotoNoticeWords | undefined;
  /** The consent card, drawn under the lead line on `consent_needed`. It is the caller's because it saves. */
  consent?: ReactNode;
  /** Dims the shutter while the camera is not ready or a photo is being taken. */
  isShutterDisabled?: boolean;
  onTakePhoto: () => void;
  onCancel: () => void;
  onAllowCamera: () => void;
  onOpenSettings: () => void;
  onTryAgain: () => void;
  onSearchInstead: () => void;
  /** Back to search and Close. */
  onLeave: () => void;
};
