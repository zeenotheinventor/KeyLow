/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

import { collectStrings } from "./collectStrings";
import * as copy from "../../src/copy";
import { edgeErrorCodeSchema } from "../../src/schemas";

// Every function the copy module exports is called with representative arguments, from a row in
// `samples/<module>.ts` beside the module's own test. The test below fails when a function is exported
// without a row, so no sentence escapes the sweep. Vite finds the sample files, so a new copy module
// brings its own file and no shared list is edited.
const sampleModules = import.meta.glob("./samples/*.ts", { eager: true });

function isSampleModule(value: unknown): value is { samples: Record<string, () => string[]> } {
  return typeof value === "object" && value !== null && "samples" in value;
}

const sampleFiles = Object.entries(sampleModules).flatMap(([filePath, module]) =>
  isSampleModule(module) ? [{ filePath, samples: module.samples }] : [],
);
const sampleCalls: Record<string, () => string[]> = Object.fromEntries(
  sampleFiles.flatMap(({ samples }) => Object.entries(samples)),
);

const exportedFunctionNames = Object.entries(copy)
  .filter(([, value]) => typeof value === "function")
  .map(([name]) => name);

// The sign up checkbox, the setup buttons that say "my targets", the Export my data row, title and mention in
// the Privacy Policy and the training starters of the assistant are the person's own words, not Ki-Lo's.
const personsOwnStatements = [
  ...copy.ASSISTANT_TRAIN_SHEET.starters,
  copy.ACCOUNT_EXPORT_COPY.moreRow.title,
  copy.ACCOUNT_EXPORT_COPY.title,
  // The Delete account screen names the same row, and its Keep my account button says my as that row does
  // (choice 11 on the delete account canvas, approved as drawn).
  copy.DELETE_ACCOUNT_COPY.exportRow.title,
  copy.DELETE_ACCOUNT_COPY.buttons.keep,
  copy.DELETE_ACCOUNT_COPY.dialog.cancelLabel,
  // The four first person buttons of the goal to routine canvas are the person's own words on a button, as
  // drawn and approved by Zee on 2026-12-05 (KEY-1142, choices 2 and 7, "the strings are as drawn").
  copy.GOAL_SUMMARY_BUILD.saveAndBuildAction,
  copy.GOAL_ROUTINE_ACTIONS.buildMyRoutine,
  copy.GOAL_ROUTINE_ACTIONS.changeMyAnswers,
  copy.GOAL_ROUTINE_ACTIONS.createMyOwnRoutine,
  // The web's downloaded footer sends the person back to the page by its name.
  copy.ACCOUNT_EXPORT_WEB_COPY.saved.footer,
  // The Privacy Policy names the row by its label.
  ...copy.PRIVACY_POLICY.sections
    .flatMap((section) => section.paragraphs)
    .filter((paragraph) => paragraph.includes(copy.ACCOUNT_EXPORT_COPY.moreRow.title)),
  ...collectStrings(copy.SIGN_UP_ACCEPTANCE),
  copy.SETUP_SHELL.setOwnTargetsLabel,
  copy.SETUP_TARGETS_ROW.title,
  copy.SETUP_TARGETS_ROW.name,
  copy.PROGRAM_TARGETS_SCREEN.setOwnTargetsLabel,
  copy.PROGRAM_TARGETS_SCREEN.dialog.body,
  copy.PROGRAM_TARGETS_SCREEN.dialog.confirmLabel,
  copy.PROGRAM_TARGETS_SCREEN.dialog.cancelLabel,
  // Plan my week is the button the person presses, in the first person as the board draws it, and it puts the
  // person's own request in the assistant's composer.
  copy.MEAL_PLAN_WORDS.emptyAction,
  copy.describePlanPrefill("2026-11-18", "2026-11-22"),
];

// Zee asked for this toast in these words, with the exclamation mark, so it is the one sentence that has one.
const sentencesWithAnExclamationMark = [copy.UPDATED_TOAST];

const allSentences = [
  ...Object.values(copy).flatMap(collectStrings),
  ...Object.values(sampleCalls).flatMap((call) => call()),
];

describe("the voice of the copy", () => {
  it("should sweep every function the module exports", () => {
    expect([...exportedFunctionNames].sort()).toEqual(Object.keys(sampleCalls).sort());
  });

  it("should find a good number of sentences to check", () => {
    expect(allSentences.length).toBeGreaterThan(100);
  });

  it("should never be empty", () => {
    for (const sentence of allSentences) {
      expect(sentence.trim()).not.toBe("");
    }
  });

  it("should use no exclamation mark", () => {
    for (const sentence of allSentences) {
      if (!sentencesWithAnExclamationMark.includes(sentence)) {
        expect(sentence).not.toContain("!");
      }
    }
  });

  it("should allow an exclamation mark in the updated toast only", () => {
    expect(allSentences.filter((sentence) => sentence.includes("!"))).toEqual([copy.UPDATED_TOAST]);
  });

  it("should use no em dash and no double hyphen stand-in", () => {
    for (const sentence of allSentences) {
      expect(sentence).not.toContain("—");
      expect(sentence).not.toContain("--");
    }
  });

  it("should join no clauses with a semicolon", () => {
    for (const sentence of allSentences) {
      expect(sentence).not.toContain(";");
    }
  });

  it("should never speak as my, I or we, and use no emoji or ticket id", () => {
    // "We" on the week strip is Wednesday, a day abbreviation and not a pronoun.
    const dayAbbreviations: readonly string[] = copy.WEEK_STRIP_DAY_NAMES;
    for (const sentence of allSentences.filter((text) => !dayAbbreviations.includes(text))) {
      // A person's own statement, such as the sign up checkbox, is the one place that says I and my.
      if (!personsOwnStatements.includes(sentence)) {
        expect(sentence).not.toMatch(/\b(my|we)\b/i);
        expect(sentence).not.toMatch(/\bI\b/);
      }
      expect(sentence).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(sentence).not.toMatch(/\b(KEY|DC)-\d+\b/);
    }
  });

  it("should show no raw edge error code", () => {
    for (const sentence of allSentences) {
      for (const code of edgeErrorCodeSchema.options) {
        expect(sentence).not.toContain(code);
      }
    }
  });
});
