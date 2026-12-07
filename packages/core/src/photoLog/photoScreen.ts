import { describeAssistantNotice } from "../copy/assistantNotices";
import { PHOTO_ASSISTANT_LEAD_LINES } from "../copy/photoLog";

import type { PhotoClientOutcome, PhotoReadItem } from "./contract";
import type { AssistantNotice } from "../assistant/notice";

/** The results of the photo screen that take the place of the camera. Each has its own board. */
export type PhotoResultScreen = "no_food" | "unclear" | "failed" | "too_large" | "offline";

/**
 * The boards of the assistant's own states that take the place of the camera. Each carries what its words need:
 * the day limit the instant it lifts, resting the day it resumes on.
 */
export type PhotoNoticeScreen =
  | { screen: "day_limit"; resetsAt: string }
  | { screen: "resting"; resumesOn: string }
  | { screen: "switched_off" }
  | { screen: "plus" }
  | { screen: "consent_needed" };

/**
 * What the photo screen does with one outcome of a read. `failed` says whether the server answered that photo
 * logging is switched off, so the app can ask again whether to offer the camera button.
 */
export type PhotoScreen =
  | { screen: "foods"; items: PhotoReadItem[] }
  | { screen: "no_food" | "unclear" | "too_large" | "offline" }
  | { screen: "failed"; photoIsOff: boolean }
  | PhotoNoticeScreen
  | { screen: "cancelled" };

/**
 * Which screen an outcome of reading a photo gives. A refusal, a time out, a file that is not a photo and a
 * failure all read the same, so the person is never told what the model thought of the picture. Every kind of
 * the outcome has a case, and the `never` below stops the build when a kind is added without one.
 */
export function photoScreenOf(outcome: PhotoClientOutcome): PhotoScreen {
  switch (outcome.kind) {
    case "foods":
      return { screen: "foods", items: outcome.items };
    case "no_food":
    case "unclear":
    case "too_large":
    case "offline":
      return { screen: outcome.kind };
    case "photo_off":
      return { screen: "failed", photoIsOff: true };
    case "refused":
    case "timed_out":
    case "not_a_photo":
    case "failed":
      return { screen: "failed", photoIsOff: false };
    case "notice":
      return photoScreenOfNotice(outcome.notice);
    case "cancelled":
      return { screen: "cancelled" };
    default:
      return outcome satisfies never;
  }
}

/** The board of a notice the server answered a photo with. A failed turn is the one failed board, as any failure is. */
function photoScreenOfNotice(notice: AssistantNotice): PhotoScreen {
  switch (notice.code) {
    case "day_limit":
      return { screen: "day_limit", resetsAt: notice.resetsAt };
    case "resting":
      return { screen: "resting", resumesOn: notice.resumesOn };
    case "switched_off":
    case "plus":
    case "consent_needed":
      return { screen: notice.code };
    case "turn_failed":
      return { screen: "failed", photoIsOff: false };
    default:
      return notice satisfies never;
  }
}

/** Where the photo screen goes when it opens: the camera, or the assistant's board that stops a photo. */
export type PhotoGate =
  | { screen: "camera" }
  | Extract<PhotoNoticeScreen, { screen: "switched_off" | "plus" | "consent_needed" }>;

/**
 * Whether the camera may start, from the assistant's status. Only what the phone knows before a photo stops
 * the camera: the kill switch, a missing consent and a missing Ki-Lo Plus. The day limit and a resting
 * assistant are the server's to say after the shutter. A status that is not known goes on to the camera, and
 * the server's answer to the photo decides. Every notice has a case, and the `never` stops the build when one is added without.
 */
export function photoGateOf(status: { notice: AssistantNotice | null } | undefined): PhotoGate {
  const notice = status?.notice ?? null;
  if (notice === null) {
    return { screen: "camera" };
  }
  switch (notice.code) {
    case "switched_off":
    case "plus":
    case "consent_needed":
      return { screen: notice.code };
    case "day_limit":
    case "resting":
    case "turn_failed":
      return { screen: "camera" };
    default:
      return notice satisfies never;
  }
}

/** The title and the two lines of a board that speaks for the assistant: the lead line, then its own words. */
export type PhotoNoticeWords = { title: string; lines: [string, string] };

/**
 * The words of the four boards that are not the consent card. The lead line says why a photo is answered with
 * news about the assistant, then come the title and the body of `describeAssistantNotice`, so the two places
 * never disagree. The day limit's time is read in `timeZone`. Plus has no board of its own: it reads like
 * switched off, so it takes that lead line.
 */
export function describePhotoNotice(
  screen: Exclude<PhotoNoticeScreen, { screen: "consent_needed" }>,
  timeZone: string,
): PhotoNoticeWords {
  switch (screen.screen) {
    case "day_limit": {
      const { title, body } = describeAssistantNotice(
        { code: "day_limit", resetsAt: screen.resetsAt },
        timeZone,
      );
      return { title, lines: [PHOTO_ASSISTANT_LEAD_LINES.day_limit, body] };
    }
    case "resting": {
      const { title, body } = describeAssistantNotice(
        { code: "resting", resumesOn: screen.resumesOn },
        timeZone,
      );
      return { title, lines: [PHOTO_ASSISTANT_LEAD_LINES.resting, body] };
    }
    case "switched_off":
    case "plus": {
      const { title, body } = describeAssistantNotice({ code: screen.screen }, timeZone);
      return { title, lines: [PHOTO_ASSISTANT_LEAD_LINES.switched_off, body] };
    }
    default:
      return screen satisfies never;
  }
}
