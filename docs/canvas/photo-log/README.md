# Photo logging designs

The approved source of the canvas "Ki-Lo photo logging", copied byte for byte. Zee approved it on 2026-12-07 ([KEY-1170](https://linear.app/sojisoft/issue/KEY-1170)): "Approve boards". What he approved is the canvas as published, with 19 boards and the choices drawn on its notes.

The published canvas is <https://claude.ai/artifact/JgN3SPnnXF5UJPcWM4Nn4w>. These files are what it holds, so an engineer can read every board without an account on the design tool. There are no rendered PNG or HTML pages here. Read the `.dc.html` files as markup: the layout, the tokens (defined in [`packages/tokens/css/kilo-tokens.css`](../../../packages/tokens/css/kilo-tokens.css)) and every string are in them. The notes in `canvas.json` hold the copy, behaviour, accessible names and the choices for each row of boards. The brief is [KEY-1143](https://linear.app/sojisoft/issue/KEY-1143) (a photo of your food fills the plate) and the design brief is [KEY-1170](https://linear.app/sojisoft/issue/KEY-1170). The words are in [`packages/core/src/copy/photoLog.ts`](../../../packages/core/src/copy/photoLog.ts), copied from the "New strings" note and the per-row copy notes. A word the notes mark as existing is not written again there, the module refers to the constant that holds it.

The opening note of `canvas.json` still says "Nothing here is approved yet. Every string is a proposal." That note was written before the approval and the file is kept as published. This README is where the approval is recorded.

## Files

Components. Each has a state prop and a `theme` prop, and its states are listed in the `data-props` enum at the end of the file.

| File                      | What it draws                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `LogSearchScreen.dc.html` | Log food, with the camera button, the first use sheet and the plate, filled from a photo or not             |
| `PhotoScreen.dc.html`     | The photo screen: the camera, its permission screens, the reading state and every result that replaces them |

Boards. Each lays out one component's state, dark and light, as one phone at 390 x 844. The titles are exactly the ones in `canvas.json`.

| File                                          | Board title                           |
| --------------------------------------------- | ------------------------------------- |
| `Main.dc.html`                                | foods.search · photo-entry            |
| `foods.search.photo-entry-with-plate.dc.html` | foods.search · photo-entry-with-plate |
| `photo.first-use.dc.html`                     | photo.first-use                       |
| `photo.capture.dc.html`                       | photo.capture                         |
| `photo.capture.permission-ask.dc.html`        | photo.capture · permission-ask        |
| `photo.capture.permission-denied.dc.html`     | photo.capture · permission-denied     |
| `photo.reading.dc.html`                       | photo.reading                         |
| `plate.from-photo.dc.html`                    | plate · from-photo                    |
| `plate.from-photo-amount-changed.dc.html`     | plate · from-photo-amount-changed     |
| `plate.from-photo-not-found.dc.html`          | plate · from-photo-not-found          |
| `photo.result.no-food.dc.html`                | photo.result · no-food                |
| `photo.result.unclear.dc.html`                | photo.result · unclear                |
| `photo.result.failed.dc.html`                 | photo.result · failed                 |
| `photo.result.too-large.dc.html`              | photo.result · too-large              |
| `photo.result.offline.dc.html`                | photo.result · offline                |
| `photo.result.day-limit.dc.html`              | photo.result · day-limit              |
| `photo.result.resting.dc.html`                | photo.result · resting                |
| `photo.result.consent-needed.dc.html`         | photo.result · consent-needed         |
| `photo.result.switched-off.dc.html`           | photo.result · switched-off           |
