import type { LogContext } from "@keylow/core/diary";

export type PlateSheetProps = {
  open: boolean;
  /**
   * Called when the person closes the sheet, or when the last row is taken off. The plate stays as it is,
   * except that a plate with no food drops its not found rows, because with no food there is no chip to open
   * the sheet to them again. It is not called while the plate is being logged, because the sheet then has to
   * stay for the answer.
   */
  onClose: () => void;
  /** Called with the words of a not found row when its Search for it is pressed: the search holds them and looks for them. */
  onSearch: (words: string) => void;
  /** The day (and hour) the search was opened for, which the plate is logged to and the totals are read for. */
  context: LogContext;
};
