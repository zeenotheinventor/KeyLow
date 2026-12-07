import { CameraView, useCameraPermissions } from "expo-camera";
import { cssInterop } from "nativewind";
import { useEffect, useRef, useState } from "react";
import { AppState, Linking } from "react-native";

import { PhotoCaptureView } from "./PhotoCaptureView";
import { choosePictureSizeWithinBound } from "./pictureSize";
import { usePhotoCapture } from "./usePhotoCapture";
import { useIsOnline } from "../../lib/connectivity";

import type { PhotoCaptureScreen } from "./PhotoCaptureView";
import type { PhotoCaptureProps } from "./types";

// The camera view takes its look from a `style` prop, so this lets it take a class, as every other view does.
cssInterop(CameraView, { className: "style" });

/**
 * The photo screen: Ki-Lo's own permission screens, the camera, reading the photo with Cancel, and every
 * result. The photo is held in memory only, and nothing of it is left on the phone.
 */
export function PhotoCapture({ onFoods, onSearchInstead, onLeave }: PhotoCaptureProps) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const isOnline = useIsOnline();
  const { phase, takePhoto, cancel, leave, tryAgain } = usePhotoCapture({
    cameraRef,
    isOnline,
    onFoods,
    onSearchInstead,
    onLeave,
  });
  const [pictureSize, setPictureSize] = useState<string | undefined>(undefined);
  const [isCameraReady, setIsCameraReady] = useState(false);
  // True once this camera has said it is ready, so a second ready (Android can rebind the camera) does not read the sizes again.
  const hasCameraSaidReadyRef = useRef(false);

  // The permission is only read when the hook mounts. A person who allowed the camera in the settings app
  // comes back to a stale refusal unless it is read again on return.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void getPermission();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [getPermission]);

  const isCameraShown =
    permission?.granted === true && (phase.kind === "camera" || phase.kind === "taking");
  // A camera that is shown again starts again, and says so again. Reset while rendering, which React allows for state that follows what is shown.
  if (!isCameraShown && isCameraReady) {
    setIsCameraReady(false);
  }
  useEffect(() => {
    if (!isCameraShown) {
      hasCameraSaidReadyRef.current = false;
    }
  }, [isCameraShown]);

  // The camera counts as ready whether or not its sizes can be read: no size chosen is the camera's own default.
  async function handleCameraReady() {
    if (hasCameraSaidReadyRef.current) {
      return;
    }
    hasCameraSaidReadyRef.current = true;
    setPictureSize(await choosePictureSizeWithinBound(cameraRef.current));
    setIsCameraReady(true);
  }

  function screenOf(): PhotoCaptureScreen {
    if (phase.kind === "result") {
      return phase.screen;
    }
    if (phase.kind === "reading") {
      return "reading";
    }
    if (permission === null) {
      return "checking";
    }
    if (permission.granted) {
      return "capture";
    }
    return permission.canAskAgain ? "permission-ask" : "permission-denied";
  }

  return (
    <PhotoCaptureView
      camera={
        isCameraShown ? (
          <CameraView
            ref={cameraRef}
            className="absolute inset-0"
            facing="back"
            mode="picture"
            onCameraReady={() => void handleCameraReady()}
            {...(pictureSize === undefined ? {} : { pictureSize })}
          />
        ) : undefined
      }
      isShutterDisabled={!isCameraReady || phase.kind !== "camera"}
      photoBase64={phase.kind === "reading" ? phase.base64 : undefined}
      screen={screenOf()}
      onAllowCamera={() => void requestPermission()}
      onCancel={cancel}
      onLeave={leave}
      onOpenSettings={() => void Linking.openSettings()}
      onSearchInstead={onSearchInstead}
      onTakePhoto={() => void takePhoto()}
      onTryAgain={tryAgain}
    />
  );
}
