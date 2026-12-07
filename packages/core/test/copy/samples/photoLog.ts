import * as copy from "../../../src/copy";

// Every function `src/copy/photoLog.ts` exports, called with the canvas's own sample words. The voice test fails
// when a function has no row, so no sentence escapes the sweep.
export const samples: Record<string, () => string[]> = {
  describeSearchForNotFound: () => [copy.describeSearchForNotFound("green sauce")],
  describeDismissNotFound: () => [copy.describeDismissNotFound("green sauce")],
};
