import type { IconName } from "../Icon";
import type { ReactNode } from "react";

/** The colour of the icon in the card's tile. Defaults to `success`, as the boards draw a write that went through. */
export type AssistantActionCardIconTone = "success" | "secondary" | "muted";

/** The ink of the line under the title. Defaults to `muted`. A card that says why Undo is gone writes it in `secondary`. */
export type AssistantActionCardSubtitleTone = "muted" | "secondary";

/**
 * How the days of a routine are drawn. `accordion` is a row for each day that opens its exercises, one at a
 * time, each exercise a name over its detail. `open` is every day open at once, each exercise on one line with
 * its detail at the end, and no day to press. Defaults to `accordion`.
 */
export type AssistantActionCardDayLayout = "accordion" | "open";

/** Whether the food or recipe line was found in the database. */
export type AssistantActionCardMatch = "matched" | "unresolved";

type AssistantActionCardRowWords = {
  /** What was asked for or made, such as "2 tbsp olive oil". Drawn exactly as given. */
  name: string;
  /** The amount and where it came from, such as "2 large eggs (100 g) · 08:10". Drawn exactly as given: the card never reformats, rounds or converts an amount. */
  detail: string;
  /** The figure on the right, such as "144 kcal". */
  value?: string | undefined;
  /** The words of the Estimate badge, drawn beside the detail. Only a line whose amount was estimated sets it. */
  estimateLabel?: string | undefined;
  /** The words of an accent badge at the right of the row, such as "Changed" on a line a recipe adjustment changed. */
  changeLabel?: string | undefined;
};

/**
 * A row either says nothing about a match, or says which it is and gives the words for it. A `matched`
 * row draws a tick named by `matchLabel` (such as "Matched"). An `unresolved` row draws a warning badge
 * with `matchLabel` (such as "Not matched") and writes the detail in the warning ink.
 */
export type AssistantActionCardRow = AssistantActionCardRowWords &
  (
    | { match?: undefined; matchLabel?: undefined }
    | { match: AssistantActionCardMatch; matchLabel: string }
  );

/** One day of a routine, drawn as a row that opens to its exercises, or open with its exercises on one line each. Every word is drawn exactly as given. */
export type AssistantActionCardDay = {
  /** The day and its focus, such as "Monday · Push". */
  name: string;
  /** What the day holds, such as "5 exercises · 15 sets · about 50 min". */
  summary: string;
  /** What the day lists when it is open: each exercise's name, and its detail such as "3 sets · 8 to 10 reps · RIR 2". A line with no detail, such as a numbered step of a recipe, draws its name alone. */
  exercises: readonly { name: string; detail?: string | undefined }[];
};

/**
 * `available` is the Undo button. `busy` is the button while the undo runs, and it does nothing on a
 * press. `done` draws no action and mutes the title, because the card stays in the thread after an Undo.
 * `unavailable` draws the label as plain words, because the entries changed since.
 */
export type AssistantActionCardUndoState = "available" | "busy" | "done" | "unavailable";

export type AssistantActionCardUndo = {
  state: AssistantActionCardUndoState;
  /** "Undo" for `available` and `busy`, and "Can't undo" for `unavailable`. A `done` card draws no label. */
  label: string;
  onPress?: (() => void) | undefined;
};

export type AssistantActionCardProps = {
  icon: IconName;
  /** Defaults to `success`. */
  iconTone?: AssistantActionCardIconTone | undefined;
  /** What the assistant did, such as "Logged 2 eggs and toast at 08:10". */
  title: string;
  subtitle?: string | undefined;
  /** Defaults to `muted`. */
  subtitleTone?: AssistantActionCardSubtitleTone | undefined;
  rows?: readonly AssistantActionCardRow[] | undefined;
  /** One row per day of a routine, after the rows and before the total. All are closed on arrival and one is open at a time. */
  days?: readonly AssistantActionCardDay[] | undefined;
  /** The index of the day that is open on arrival, for a story. A card in the thread leaves it out, so every day is closed. It has no effect on the `open` day layout. */
  initiallyOpenDay?: number | undefined;
  /** Defaults to `accordion`, which is how every card in the thread draws its days. */
  dayLayout?: AssistantActionCardDayLayout | undefined;
  /** What sits between the header and the rows, such as the figures of a suggested recipe. It is drawn as given and sets its own divider. */
  lead?: ReactNode;
  /** The line under the rows, such as "232 kcal · P 15 g · C 17 g · F 10 g". */
  total?: string | undefined;
  note?: string | undefined;
  /** A line under the card that opens what it made, such as "Open in recipe editor". It stays after an Undo. */
  link?: { label: string; onPress: () => void } | undefined;
  /** What sits at the very end of the card, under the link, such as the buttons of a suggested recipe. It is drawn as given and sets its own divider. */
  footer?: ReactNode;
  // Every card that records a write must pass `undo`: leaving it out is only for a card that wrote nothing.
  /** The Undo of a write. Leave it out for a card that made no write, which draws no action and keeps its title in the primary ink. */
  undo?: AssistantActionCardUndo | undefined;
};
