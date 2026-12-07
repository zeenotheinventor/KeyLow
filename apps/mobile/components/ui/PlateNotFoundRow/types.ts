/**
 * A food the photo named that the catalogue does not have, on the plate. Every text is given already
 * written, as a `PlateRow`'s are: the words the photo gave, the line, the search button's label and the
 * two accessible names, which carry the words so each row's buttons tell apart. The row counts nothing
 * and logs nothing, and it knows nothing of photos.
 */
export type PlateNotFoundRowProps = {
  /** The words from the photo, in plain weight: "green sauce". */
  words: string;
  /** What it says about the food: "Not found, so not on your plate". */
  line: string;
  /** What the search button reads: "Search for it". */
  searchLabel: string;
  /** The search button's accessible name, from the words: "Search for green sauce". */
  searchName: string;
  /** The X's accessible name, from the words: "Dismiss green sauce". */
  dismissName: string;
  onSearch: () => void;
  onDismiss: () => void;
  /** Dims the row to 40 percent and stops both buttons responding, while the plate is being logged. */
  disabled?: boolean | undefined;
};
