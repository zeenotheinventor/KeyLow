import {
  ASSISTANT_CONSENT_CARD,
  PHOTO_ASSISTANT_LEAD_LINES,
  PHOTO_CAMERA_PERMISSION,
  PHOTO_RESULTS,
  PHOTO_SCREEN,
} from "@keylow/core/copy";
import { vars } from "nativewind";
import { useEffect } from "react";
import { AccessibilityInfo, Image, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CameraPermissionPrompt } from "../../BarcodeScanner/CameraPermissionPrompt";
import { LookupProgress } from "../../BarcodeScanner/ScanResult/LookupProgress";
import { Button, PhotoResult, SheetHeader, ShutterButton, Text } from "../../ui";

import type { PhotoCaptureScreen, PhotoCaptureViewProps } from "./types";
import type { IconName, PhotoResultProps } from "../../ui";
import type { PhotoNoticeWords } from "@keylow/core";

type ResultWords = Pick<PhotoResultProps, "icon" | "tone" | "title" | "lines" | "announce">;

// What each result says and draws, from the boards of `photo.result`.
const resultWords = {
  no_food: {
    icon: "SearchX",
    title: PHOTO_RESULTS.noFood.title,
    lines: [PHOTO_RESULTS.noFood.body],
    announce: "status",
  },
  unclear: {
    icon: "CircleAlert",
    title: PHOTO_RESULTS.unclear.title,
    lines: [PHOTO_RESULTS.unclear.body],
    announce: "status",
  },
  failed: {
    icon: "TriangleAlert",
    tone: "danger",
    title: PHOTO_RESULTS.failed.title,
    lines: [PHOTO_RESULTS.failed.body],
    announce: "alert",
  },
  too_large: {
    icon: "CircleAlert",
    title: PHOTO_RESULTS.tooLarge.title,
    lines: [PHOTO_RESULTS.tooLarge.body],
    announce: "status",
  },
  offline: {
    icon: "WifiOff",
    title: PHOTO_RESULTS.offline.title,
    lines: [PHOTO_RESULTS.offline.body, PHOTO_RESULTS.offline.hint],
    announce: "status",
  },
} satisfies Partial<Record<PhotoCaptureScreen, ResultWords>>;

type ResultScreen = keyof typeof resultWords;

const isResultScreen = (screen: PhotoCaptureScreen): screen is ResultScreen =>
  screen in resultWords;

// The icon of each board that speaks for the assistant. Plus has no board of its own and is drawn like switched off.
const assistantIcons = {
  day_limit: "Clock",
  resting: "Moon",
  switched_off: "PowerOff",
  plus: "PowerOff",
} satisfies Partial<Record<PhotoCaptureScreen, IconName>>;

type AssistantResultScreen = keyof typeof assistantIcons;

const isAssistantResultScreen = (screen: PhotoCaptureScreen): screen is AssistantResultScreen =>
  screen in assistantIcons;

/**
 * What iOS is told when a screen appears, because nothing there says a status or an alert on its own: the
 * `status` and `alert` roles carry no trait on iOS and `aria-live` is Android only. Android's live region
 * already says it, so Android is told nothing here and nothing is said twice.
 */
function announcementOf(
  screen: PhotoCaptureScreen,
  assistantWords: PhotoNoticeWords | undefined,
): string | undefined {
  if (screen === "reading") {
    return `${PHOTO_SCREEN.reading}. ${PHOTO_SCREEN.readingWait}`;
  }
  if (isResultScreen(screen)) {
    const { title, lines } = resultWords[screen];
    return `${title}. ${lines.join(" ")}`;
  }
  if (isAssistantResultScreen(screen) && assistantWords !== undefined) {
    return `${assistantWords.title}. ${assistantWords.lines.join(" ")}`;
  }
  // The card keeps its own status role, which says its title and paragraphs where a live region exists. This line is what comes before it.
  if (screen === "consent_needed") {
    return `${PHOTO_ASSISTANT_LEAD_LINES.consent_needed}. ${ASSISTANT_CONSENT_CARD.title}`;
  }
  return undefined;
}

/**
 * The photo screen as the boards of `docs/canvas/photo-log` draw it: the stack header, then the camera and
 * the panel under it, or what takes the camera's place. It decides nothing and holds no photo of its own, so
 * a story can open every board without a camera.
 */
export function PhotoCaptureView({
  screen,
  camera,
  photoBase64,
  assistantWords,
  consent,
  isShutterDisabled = false,
  onTakePhoto,
  onCancel,
  onAllowCamera,
  onOpenSettings,
  onTryAgain,
  onSearchInstead,
  onLeave,
}: PhotoCaptureViewProps) {
  const insets = useSafeAreaInsets();

  const announcement = announcementOf(screen, assistantWords);
  useEffect(() => {
    if (Platform.OS === "ios" && announcement !== undefined) {
      AccessibilityInfo.announceForAccessibility(announcement);
    }
  }, [screen, announcement]);

  return (
    // The insets are runtime values no class can name, so they go through variables, as the scanner's do.
    // The panel under the camera is the inset and 8 points, which is the board's 42 on a phone with a 34 point inset.
    <View
      className="flex-1 bg-background pt-[var(--inset-top)]"
      style={vars({
        "--inset-top": insets.top,
        "--inset-bottom": insets.bottom,
        "--panel-bottom": insets.bottom + 8,
      })}
    >
      <SheetHeader
        leading={{ icon: "ChevronLeft", label: PHOTO_SCREEN.backName, onPress: onLeave }}
        title={PHOTO_SCREEN.title}
        trailing={{ icon: "X", label: PHOTO_SCREEN.closeName, onPress: onLeave }}
        variant="stack"
      />
      {screen === "capture" ? (
        <>
          <View
            accessible
            aria-label={PHOTO_SCREEN.cameraName}
            className="min-h-0 flex-1 overflow-hidden bg-camera"
            role="img"
          >
            {camera}
          </View>
          <View className="min-h-[196px] items-center gap-4 border-t border-border bg-surface-sheet px-4 pb-[var(--panel-bottom)] pt-4">
            <Text className="text-center">{PHOTO_SCREEN.hint}</Text>
            <ShutterButton
              disabled={isShutterDisabled}
              label={PHOTO_SCREEN.shutterName}
              onPress={onTakePhoto}
            />
          </View>
        </>
      ) : null}
      {screen === "reading" ? (
        <>
          <View className="min-h-0 flex-1 overflow-hidden bg-camera">
            {photoBase64 === undefined ? null : (
              // A React Native `Image` and never `expo-image`, which caches what it shows to the disk.
              <Image
                accessible
                aria-label={PHOTO_SCREEN.stillName}
                className="absolute inset-0 h-full w-full"
                resizeMode="cover"
                role="img"
                source={{ uri: `data:image/jpeg;base64,${photoBase64}` }}
              />
            )}
            <View aria-hidden className="absolute inset-0 bg-viewfinder-dim" />
          </View>
          <View className="min-h-[196px] justify-between gap-3 border-t border-border bg-surface-sheet px-4 pb-[var(--panel-bottom)] pt-4">
            <LookupProgress detail={PHOTO_SCREEN.readingWait} message={PHOTO_SCREEN.reading} />
            <Button fullWidth size="lg" variant="secondary" onPress={onCancel}>
              {PHOTO_SCREEN.cancelAction}
            </Button>
          </View>
        </>
      ) : null}
      {screen === "permission-ask" ? (
        <CameraPermissionPrompt
          canAskAgain
          onAllowCamera={onAllowCamera}
          onOpenSettings={onOpenSettings}
          words={PHOTO_CAMERA_PERMISSION.ask}
        />
      ) : null}
      {screen === "permission-denied" ? (
        <CameraPermissionPrompt
          canAskAgain={false}
          onAllowCamera={onAllowCamera}
          onOpenSettings={onOpenSettings}
          secondaryAction={{
            label: PHOTO_CAMERA_PERMISSION.denied.searchInsteadAction,
            onPress: onSearchInstead,
          }}
          words={PHOTO_CAMERA_PERMISSION.denied}
        />
      ) : null}
      {isResultScreen(screen) ? (
        <PhotoResult
          {...resultWords[screen]}
          mainAction={{ label: PHOTO_RESULTS.tryAgainAction, onPress: onTryAgain }}
          quietAction={{ label: PHOTO_RESULTS.searchInsteadAction, onPress: onSearchInstead }}
        />
      ) : null}
      {isAssistantResultScreen(screen) && assistantWords !== undefined ? (
        // Nothing to try again, so Search instead is the main and only button, as the boards draw it.
        <PhotoResult
          announce="status"
          icon={assistantIcons[screen]}
          lines={assistantWords.lines}
          mainAction={{ label: PHOTO_RESULTS.searchInsteadAction, onPress: onSearchInstead }}
          title={assistantWords.title}
        />
      ) : null}
      {screen === "consent_needed" ? consent : null}
    </View>
  );
}
