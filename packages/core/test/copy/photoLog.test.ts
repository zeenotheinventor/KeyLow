import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  ASSISTANT_CARD_WORDS,
  ASSISTANT_CONSENT_CARD,
  BARCODE_SCAN,
  CAMERA_PERMISSION,
  FOOD_FORM,
  HEALTH_ACCESS,
  OFFLINE_BANNER,
  PHOTO_ASSISTANT_LEAD_LINES,
  PHOTO_CAMERA_BUTTON_NAME,
  PHOTO_CAMERA_PERMISSION,
  PHOTO_FIRST_USE,
  PHOTO_PLATE,
  PHOTO_RESULTS,
  PHOTO_SCREEN,
  PHOTO_SEARCH_INSTEAD,
  RETRY_LABEL,
  describeDismissNotFound,
  describeSearchForNotFound,
} from "../../src/copy";

// Each expected value is a literal copied from the "New strings (proposals)" note of docs/canvas/photo-log/canvas.json.
describe("the photo logging copy", () => {
  describe("Log food", () => {
    it("should name the camera button, which has no visible words", () => {
      expect(PHOTO_CAMERA_BUTTON_NAME).toBe("Take a photo of your food");
    });
  });

  describe("the first use notice", () => {
    it("should say where the photo goes in Zee's sentence", () => {
      expect(PHOTO_FIRST_USE.title).toBe("Where your photo goes");
      expect(PHOTO_FIRST_USE.body).toBe(
        "Your photo is sent to our AI provider to name the foods. Ki-Lo does not keep it.",
      );
    });

    it("should ask for faces and private things to be kept out of the shot", () => {
      expect(PHOTO_FIRST_USE.tip).toBe("Keep faces and anything private out of the shot.");
    });

    it("should reuse the existing Continue and Not now words", () => {
      expect(PHOTO_FIRST_USE.continueAction).toBe(HEALTH_ACCESS.explain.primary);
      expect(PHOTO_FIRST_USE.notNowAction).toBe(ASSISTANT_CONSENT_CARD.notNowLabel);
    });
  });

  describe("the photo screen", () => {
    it("should word the camera and the shutter", () => {
      expect(PHOTO_SCREEN.title).toBe("Photo of your food");
      expect(PHOTO_SCREEN.cameraName).toBe("Camera view");
      expect(PHOTO_SCREEN.hint).toBe("Hold the phone above your plate, with all the food in view");
      expect(PHOTO_SCREEN.shutterName).toBe("Take photo");
    });

    it("should word the state while the photo is read", () => {
      expect(PHOTO_SCREEN.stillName).toBe("Your photo");
      expect(PHOTO_SCREEN.reading).toBe("Reading your photo");
      expect(PHOTO_SCREEN.readingWait).toBe("This can take up to a minute.");
    });

    it("should reuse the scanner's header names and the existing Cancel", () => {
      expect(PHOTO_SCREEN.backName).toBe(BARCODE_SCAN.backLabel);
      expect(PHOTO_SCREEN.closeName).toBe(BARCODE_SCAN.closeLabel);
      expect(PHOTO_SCREEN.cancelAction).toBe(FOOD_FORM.cancel);
    });
  });

  describe("the camera permission screens", () => {
    it("should word the body of the screen that asks", () => {
      expect(PHOTO_CAMERA_PERMISSION.ask.body).toBe(
        "Ki-Lo uses the camera to take a photo of your food, so it can name the foods and put them on your plate.",
      );
    });

    it("should word the body of the screen shown once the camera is refused", () => {
      expect(PHOTO_CAMERA_PERMISSION.denied.body).toBe(
        "Ki-Lo cannot take a photo without the camera. Open the settings, allow camera access for Ki-Lo, then come back to take your photo.",
      );
    });

    it("should reuse the titles and buttons of the barcode camera permission", () => {
      expect(PHOTO_CAMERA_PERMISSION.ask.title).toBe(CAMERA_PERMISSION.ask.title);
      expect(PHOTO_CAMERA_PERMISSION.ask.action).toBe(CAMERA_PERMISSION.ask.action);
      expect(PHOTO_CAMERA_PERMISSION.denied.title).toBe(CAMERA_PERMISSION.denied.title);
      expect(PHOTO_CAMERA_PERMISSION.denied.action).toBe(CAMERA_PERMISSION.denied.action);
    });

    it("should offer Search instead beside Open settings", () => {
      expect(PHOTO_CAMERA_PERMISSION.denied.searchInsteadAction).toBe("Search instead");
    });
  });

  describe("the plate", () => {
    it("should say that the amounts are estimates", () => {
      expect(PHOTO_PLATE.estimatesLine).toBe(
        "Amounts are estimates from your photo. Check each one before you log.",
      );
    });

    it("should end an estimate's amount field name with the photo", () => {
      expect(PHOTO_PLATE.estimateAmountNameSuffix).toBe(", estimate from your photo");
    });

    it("should say a food the catalogue does not have is not on the plate", () => {
      expect(PHOTO_PLATE.notFoundLine).toBe("Not found, so not on your plate");
    });

    it("should word the not found row's search button", () => {
      expect(PHOTO_PLATE.searchForItAction).toBe("Search for it");
    });

    it("should reuse the existing Estimate badge word", () => {
      expect(PHOTO_PLATE.estimateBadge).toBe(ASSISTANT_CARD_WORDS.estimateLabel);
    });

    it("should name the search button for the words from the photo", () => {
      expect(describeSearchForNotFound("green sauce")).toBe("Search for green sauce");
    });

    it("should name the dismiss button for the words from the photo", () => {
      expect(describeDismissNotFound("green sauce")).toBe("Dismiss green sauce");
    });
  });

  describe("the results", () => {
    it("should word Search instead once, for every result", () => {
      expect(PHOTO_SEARCH_INSTEAD).toBe("Search instead");
    });

    it("should word no food found", () => {
      expect(PHOTO_RESULTS.noFood).toEqual({
        title: "No food found in the photo",
        body: "Take another photo with the food in view, or search for what you ate.",
      });
    });

    it("should word a photo that was not clear enough", () => {
      expect(PHOTO_RESULTS.unclear).toEqual({
        title: "The photo was not clear enough",
        body: "It may be blurred or too dark. Take another one in good light, with the food in focus.",
      });
    });

    it("should word a photo that could not be read", () => {
      expect(PHOTO_RESULTS.failed).toEqual({
        title: "The photo could not be read",
        body: "Nothing was added to your plate. Take the photo again, or search for the food.",
      });
    });

    it("should word a photo that is too large", () => {
      expect(PHOTO_RESULTS.tooLarge).toEqual({
        title: "The photo is too large to send",
        body: "Nothing was sent. Take the photo again.",
      });
    });

    it("should word being offline, under the existing offline title", () => {
      expect(PHOTO_RESULTS.offline).toEqual({
        title: OFFLINE_BANNER.title,
        body: "Reading a photo needs a connection. Nothing was sent.",
        hint: "You can still search and fill your plate.",
      });
    });

    it("should reuse the existing Try again word", () => {
      expect(PHOTO_RESULTS.tryAgainAction).toBe(RETRY_LABEL);
    });

    it("should offer Search instead on every result", () => {
      expect(PHOTO_RESULTS.searchInsteadAction).toBe(PHOTO_SEARCH_INSTEAD);
    });
  });

  describe("the lead lines of the assistant's results", () => {
    it("should say each photo uses a turn when the day limit is reached", () => {
      expect(PHOTO_ASSISTANT_LEAD_LINES.day_limit).toBe(
        "Each photo uses one of the assistant's turns.",
      );
    });

    it("should say photos are read by the assistant when it is resting or switched off", () => {
      expect(PHOTO_ASSISTANT_LEAD_LINES.resting).toBe("Photos are read by the assistant.");
      expect(PHOTO_ASSISTANT_LEAD_LINES.switched_off).toBe("Photos are read by the assistant.");
    });

    it("should say the assistant is not turned on when consent is needed", () => {
      expect(PHOTO_ASSISTANT_LEAD_LINES.consent_needed).toBe(
        "Photos are read by the assistant, which is not turned on for your account.",
      );
    });

    it("should hold only the four assistant results the canvas draws", () => {
      expect(Object.keys(PHOTO_ASSISTANT_LEAD_LINES).sort()).toEqual([
        "consent_needed",
        "day_limit",
        "resting",
        "switched_off",
      ]);
    });
  });

  describe("the prose rules", () => {
    const strings: string[] = [];
    const collect = (value: unknown): void => {
      if (typeof value === "string") {
        strings.push(value);
      } else if (typeof value === "object" && value !== null) {
        Object.values(value).forEach(collect);
      }
    };
    [
      PHOTO_CAMERA_BUTTON_NAME,
      PHOTO_FIRST_USE,
      PHOTO_SCREEN,
      PHOTO_CAMERA_PERMISSION,
      PHOTO_PLATE,
      PHOTO_SEARCH_INSTEAD,
      PHOTO_RESULTS,
      PHOTO_ASSISTANT_LEAD_LINES,
      describeSearchForNotFound("green sauce"),
      describeDismissNotFound("green sauce"),
    ].forEach(collect);

    it("should hold some strings to check", () => {
      expect(strings.length).toBeGreaterThan(30);
    });

    it.each([
      ["an em dash", /—/u],
      ["a semicolon", /;/u],
      ["two hyphens", /--/u],
    ])("should hold no %s in any string", (_name, pattern) => {
      expect(strings.filter((text) => pattern.test(text))).toEqual([]);
    });
  });

  describe("the module's source", () => {
    const source = readFileSync(
      path.join(import.meta.dirname, "..", "..", "src", "copy", "photoLog.ts"),
      "utf8",
    );

    it.each([
      "Try again",
      "Cancel",
      "Continue",
      "Not now",
      "Back to search",
      "Close",
      "Estimate",
      "Camera access",
      "Allow camera",
      "Open settings",
      "You're offline",
    ])("should not repeat the existing word %s as a second literal", (word) => {
      expect(source).not.toContain(`"${word}"`);
    });

    it("should name the canvas folder and the approval date", () => {
      expect(source).toContain("docs/canvas/photo-log");
      expect(source).toContain("2026-12-07");
    });
  });
});
