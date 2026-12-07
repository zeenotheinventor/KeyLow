import { keys, usePhotoRead } from "@keylow/api-client";
import { PHOTO_JPEG_QUALITY, photoScreenOf } from "@keylow/core";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";

import { deleteTakenPicture, emptyCameraCache } from "./photoFiles";
import { makePhotoUpright } from "./photoUpright";

import type { PhotoCaptureProps } from "./types";
import type { PhotoClientOutcome, PhotoNoticeScreen, PhotoResultScreen } from "@keylow/core";
import type { CameraView } from "expo-camera";
import type { RefObject } from "react";

/** The photo's base64 lives only here, in the `reading` phase. Every other phase has nothing of it. */
type Phase =
  | { kind: "camera" }
  | { kind: "taking" }
  | { kind: "reading"; base64: string }
  | { kind: "result"; screen: PhotoResultScreen }
  | { kind: "notice"; board: PhotoNoticeScreen };

type UsePhotoCaptureInput = PhotoCaptureProps & {
  cameraRef: RefObject<CameraView | null>;
  isOnline: boolean;
};

/**
 * Takes a photo, sends it through the one `usePhotoRead` and shows what comes back. One press is one photo,
 * and one `AbortController` belongs to it. Cancel, Back, Close and the screen going away abort it, and an
 * outcome that arrives after an abort is ignored. The file the camera writes is deleted the moment the
 * picture is taken, and the camera's cache folder is emptied when the screen opens and when it closes.
 */
export function usePhotoCapture({
  cameraRef,
  isOnline,
  onFoods,
  onSearchInstead,
  onLeave,
}: UsePhotoCaptureInput) {
  const { read } = usePhotoRead();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>(
    isOnline ? { kind: "camera" } : { kind: "result", screen: "offline" },
  );
  // The photo being taken or read. Set the moment the shutter is pressed, so a second press is refused at once.
  const controllerRef = useRef<AbortController | null>(null);

  const abortPhoto = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => {
    emptyCameraCache();
    return () => {
      abortPhoto();
      emptyCameraCache();
    };
  }, [abortPhoto]);

  function showOutcome(outcome: PhotoClientOutcome) {
    const next = photoScreenOf(outcome);
    switch (next.screen) {
      case "foods":
        setPhase({ kind: "camera" });
        onFoods(next.items);
        return;
      case "cancelled":
        setPhase({ kind: "camera" });
        return;
      case "day_limit":
      case "resting":
      case "switched_off":
      case "plus":
      case "consent_needed":
        // The photo is already gone: the `reading` phase held it and this phase has none.
        setPhase({ kind: "notice", board: next });
        return;
      case "failed":
        if (next.photoIsOff) {
          void queryClient.invalidateQueries({ queryKey: keys.assistant.photoFeatures });
        }
        setPhase({ kind: "result", screen: "failed" });
        return;
      default:
        setPhase({ kind: "result", screen: next.screen });
    }
  }

  async function takePhoto() {
    const camera = cameraRef.current;
    if (camera === null || controllerRef.current !== null) {
      return;
    }
    const controller = new AbortController();
    // A function, so the check after each await is read afresh: Cancel, Back or the screen going away abort during it.
    const wasAborted = () => controller.signal.aborted;
    controllerRef.current = controller;
    setPhase({ kind: "taking" });

    const base64 = await takePictureAndDeleteFile(camera);
    if (wasAborted()) {
      return;
    }
    if (base64 === undefined) {
      controllerRef.current = null;
      setPhase({ kind: "result", screen: "failed" });
      return;
    }

    setPhase({ kind: "reading", base64 });
    // The reading board is already up while the photo is turned upright. A photo that cannot be is never sent as it is.
    const uprightBase64 = await makeUprightWithoutRejecting(base64, controller.signal);
    if (wasAborted()) {
      return;
    }
    if (uprightBase64 === undefined) {
      controllerRef.current = null;
      setPhase({ kind: "result", screen: "failed" });
      return;
    }
    const outcome = await readWithoutRejecting(read, uprightBase64, controller.signal);
    if (wasAborted()) {
      return;
    }
    controllerRef.current = null;
    showOutcome(outcome);
  }

  function cancel() {
    abortPhoto();
    setPhase({ kind: "camera" });
  }

  function leave() {
    abortPhoto();
    onLeave();
  }

  // Offline asks the connection again, and stays where it is while there is still none.
  function tryAgain() {
    if (phase.kind === "result" && phase.screen === "offline" && !isOnline) {
      return;
    }
    setPhase({ kind: "camera" });
  }

  return { phase, takePhoto, cancel, leave, tryAgain, searchInstead: onSearchInstead };
}

const PICTURE_OPTIONS = { quality: PHOTO_JPEG_QUALITY, base64: true, exif: false };

/**
 * The camera's base64, or undefined when it could not take the picture or gave none. The file it wrote is
 * deleted the moment the call resolves, in a `finally`, before anything else happens with the photo.
 */
async function takePictureAndDeleteFile(camera: CameraView): Promise<string | undefined> {
  try {
    const picture = await camera.takePictureAsync(PICTURE_OPTIONS);
    try {
      return picture.base64;
    } finally {
      deleteTakenPicture(picture.uri);
    }
  } catch {
    // The camera can throw after it wrote the file, and there is then no uri to delete. Its folder is swept now, not at unmount.
    emptyCameraCache();
    return undefined;
  }
}

/** `makePhotoUpright` never rejects, but a screen that holds a person's photo does not depend on that. A throw is a failure. */
async function makeUprightWithoutRejecting(
  base64: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  try {
    return await makePhotoUpright(base64, signal);
  } catch {
    return undefined;
  }
}

/** `read` never rejects, but a screen that holds a person's photo does not depend on that. A throw is a failure. */
async function readWithoutRejecting(
  read: ReturnType<typeof usePhotoRead>["read"],
  base64: string,
  signal: AbortSignal,
): Promise<PhotoClientOutcome> {
  try {
    return await read(base64, { signal });
  } catch {
    return { kind: "failed" };
  }
}
