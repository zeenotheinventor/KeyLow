import type { IconName } from "../Icon";

export type PhotoResultTone = "neutral" | "danger";

/** One button under the words: its label and what pressing it does. */
export type PhotoResultAction = {
  label: string;
  onPress: () => void;
};

/**
 * One result that takes the place of the camera: a tile with an icon, a title, one or two lines, a main
 * action and a quiet one. Every word is the caller's, from `@keylow/core/copy`. It knows nothing of photos
 * or the network.
 */
export type PhotoResultProps = {
  /** The glyph in the 56 point tile. */
  icon: IconName;
  /** `danger` writes the tile in the danger colours, for a failure. Defaults to `neutral`. */
  tone?: PhotoResultTone | undefined;
  title: string;
  /** One or two plain lines under the title. */
  lines: readonly [string] | readonly [string, string];
  /** The main action, drawn as a large primary button. */
  mainAction: PhotoResultAction;
  /** The quiet action under it, drawn as a large ghost button. Leave it out where there is none. */
  quietAction?: PhotoResultAction | undefined;
  /** How a screen reader says the title and the lines when the result appears: a polite status, or an alert for a failure. */
  announce: "status" | "alert";
};
