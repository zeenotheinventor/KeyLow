import type { PhotoClientOutcome, PhotoReadItem } from "./contract";
import type { AssistantNotice } from "../assistant/notice";

/** The results of the photo screen that take the place of the camera. Each has its own board. */
export type PhotoResultScreen = "no_food" | "unclear" | "failed" | "too_large" | "offline";

/**
 * What the photo screen does with one outcome of a read. `failed` says whether the server answered that photo
 * logging is switched off, so the app can ask again whether to offer the camera button.
 */
export type PhotoScreen =
  | { screen: "foods"; items: PhotoReadItem[] }
  | { screen: "no_food" | "unclear" | "too_large" | "offline" }
  | { screen: "failed"; photoIsOff: boolean }
  | { screen: "notice"; notice: AssistantNotice }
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
      return { screen: "notice", notice: outcome.notice };
    case "cancelled":
      return { screen: "cancelled" };
    default:
      return outcome satisfies never;
  }
}
