import { ASSISTANT_CARD_WORDS, ASSISTANT_CONSENT_CARD } from "./assistantNotices";
import { BARCODE_SCAN, CAMERA_PERMISSION } from "./barcode";
import { OFFLINE_BANNER } from "./diary";
import { RETRY_LABEL } from "./errors";
import { FOOD_FORM } from "./foodForm";
import { HEALTH_ACCESS } from "./weight";

import type { AssistantNoticeCode } from "../assistant/notice";

/*
 * The words of photo logging (KEY-1143): a photo of your food fills the plate. They are the ones on the
 * boards of docs/canvas/photo-log, which Zee approved on 2026-12-07 (KEY-1170), taken from the "New strings"
 * note of `canvas.json` and the per-row notes. A word the notes mark as existing is not written again here.
 * It refers to the constant that already holds it, so the two places can never disagree. The assistant's
 * notices and its consent card stay in `assistantNotices.ts`, and a screen takes them from there.
 */

/** Log food, the camera button. It has no visible words, so this is its accessible name. */
export const PHOTO_CAMERA_BUTTON_NAME = "Take a photo of your food";

/** The quiet action on every result, and the main one where there is nothing to try again. */
export const PHOTO_SEARCH_INSTEAD = "Search instead";

/** The sheet shown the first time the camera button is pressed on a phone. */
export const PHOTO_FIRST_USE = {
  title: "Where your photo goes",
  body: "Your photo is sent to our AI provider to name the foods. Ki-Lo does not keep it.",
  tip: "Keep faces and anything private out of the shot.",
  // Continue is the app's shared word for that action. It is borrowed from the weight screen because no shared
  // constant exists yet, so a change to that screen's wording changes this sheet too.
  continueAction: HEALTH_ACCESS.explain.primary,
  notNowAction: ASSISTANT_CONSENT_CARD.notNowLabel,
};

/** The photo screen: its header, the camera, the shutter and the state while the photo is read. */
export const PHOTO_SCREEN = {
  title: "Photo of your food",
  backName: BARCODE_SCAN.backLabel,
  closeName: BARCODE_SCAN.closeLabel,
  cameraName: "Camera view",
  hint: "Hold the phone above your plate, with all the food in view",
  shutterName: "Take photo",
  stillName: "Your photo",
  reading: "Reading your photo",
  readingWait: "This can take up to a minute.",
  // Cancel is the app's shared word for that action. It is borrowed from the food form because no shared
  // constant exists yet, so a change to that form's wording changes this button too.
  cancelAction: FOOD_FORM.cancel,
};

/** The two screens that stand in for the camera. The titles and buttons are the barcode scanner's, the bodies speak of photos. */
export const PHOTO_CAMERA_PERMISSION = {
  ask: {
    title: CAMERA_PERMISSION.ask.title,
    body: "Ki-Lo uses the camera to take a photo of your food, so it can name the foods and put them on your plate.",
    action: CAMERA_PERMISSION.ask.action,
  },
  denied: {
    title: CAMERA_PERMISSION.denied.title,
    body: "Ki-Lo cannot take a photo without the camera. Open the settings, allow camera access for Ki-Lo, then come back to take your photo.",
    action: CAMERA_PERMISSION.denied.action,
    searchInsteadAction: PHOTO_SEARCH_INSTEAD,
  },
};

/** The plate after a photo: the line above the rows, the Estimate badge and the row for a food the catalogue does not have. */
export const PHOTO_PLATE = {
  estimatesLine: "Amounts are estimates from your photo. Check each one before you log.",
  estimateBadge: ASSISTANT_CARD_WORDS.estimateLabel,
  /** Added to the end of an amount field's name while its row is still an estimate. */
  estimateAmountNameSuffix: ", estimate from your photo",
  notFoundLine: "Not found, so not on your plate",
  searchForItAction: "Search for it",
};

/** The name of the not found row's search button, from the words the photo gave: "Search for green sauce". */
export const describeSearchForNotFound = (words: string): string => `Search for ${words}`;

/** The name of the not found row's X, from the words the photo gave: "Dismiss green sauce". */
export const describeDismissNotFound = (words: string): string => `Dismiss ${words}`;

/**
 * The results that take the place of the camera. Failed is the one set of words for a failure, a refusal, a
 * time out and a file that is not a photo, so the person is never told what the model thought of the picture.
 */
export const PHOTO_RESULTS = {
  noFood: {
    title: "No food found in the photo",
    body: "Take another photo with the food in view, or search for what you ate.",
  },
  unclear: {
    title: "The photo was not clear enough",
    body: "It may be blurred or too dark. Take another one in good light, with the food in focus.",
  },
  failed: {
    title: "The photo could not be read",
    body: "Nothing was added to your plate. Take the photo again, or search for the food.",
  },
  tooLarge: {
    title: "The photo is too large to send",
    body: "Nothing was sent. Take the photo again.",
  },
  offline: {
    title: OFFLINE_BANNER.title,
    body: "Reading a photo needs a connection. Nothing was sent.",
    hint: "You can still search and fill your plate.",
  },
  tryAgainAction: RETRY_LABEL,
  searchInsteadAction: PHOTO_SEARCH_INSTEAD,
};

/**
 * The one line that comes before the assistant's own words on the four results the assistant gives, so a
 * person who took a photo is not told about an assistant they did not open. The words after it are
 * `describeAssistantNotice` and `ASSISTANT_CONSENT_CARD`.
 */
export const PHOTO_ASSISTANT_LEAD_LINES = {
  consent_needed: "Photos are read by the assistant, which is not turned on for your account.",
  day_limit: "Each photo uses one of the assistant's turns.",
  resting: "Photos are read by the assistant.",
  switched_off: "Photos are read by the assistant.",
} satisfies Partial<Record<AssistantNoticeCode, string>>;
