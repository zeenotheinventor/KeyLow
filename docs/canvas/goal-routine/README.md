# Goal to routine designs

The approved source of the canvas "Ki-Lo goal to routine", copied byte for byte. Zee approved it on 2026-12-05 ([KEY-1142](https://linear.app/sojisoft/issue/KEY-1142)): "Approved, file them". What he approved is the canvas as published in round 2, with 23 boards and the choices settled in the comments of that ticket.

The published canvas is <https://claude.ai/artifact/3z8rMtSzG3DtZj3ohriSgD>. These files are what it holds, so an engineer can read every board without an account on the design tool. There are no rendered PNG or HTML pages here. Read the `.dc.html` files as markup: the layout, the tokens (defined in [`packages/tokens/css/kilo-tokens.css`](../../../packages/tokens/css/kilo-tokens.css)) and every string are in them. The notes in `canvas.json` hold the copy, behaviour, accessible names and the choices for each row of boards. The brief is [KEY-1141](https://linear.app/sojisoft/issue/KEY-1141) (saving a training goal gives you a weekly routine, and Train stops asking for a goal you already set). The words are in [`packages/core/src/copy/goalRoutineScreens.ts`](../../../packages/core/src/copy/goalRoutineScreens.ts), copied from the `new-strings` note and the per-row copy notes, and [KEY-1148](https://linear.app/sojisoft/issue/KEY-1148) landed them with this folder.

## Files

Components. Each has a state prop and a `theme` prop, and its states are listed in the `data-props` enum at the end of the file.

| File                         | What it draws                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GoalSummaryScreen.dc.html`  | Your priorities, with the footer of every state of the end of the goal flow and of a stored goal         |
| `BuiltRoutineScreen.dc.html` | The built routine, with its replaced, undone, undo failed, undo unavailable and undo other active states |
| `GoalSavedScreen.dc.html`    | Goal saved, with the offer to build a routine from the new answers                                       |
| `TrainScreen.dc.html`        | Train for a goal with no routine, for no routine with a goal set, and for a routine just built           |
| `BodyFigure.dc.html`         | The body figure the priorities and Train boards draw                                                     |

Boards. Each lays out one component's state, dark and light, as one phone at 390 x 844. The titles are exactly the ones in `canvas.json`.

| File                                            | Board title                             |
| ----------------------------------------------- | --------------------------------------- |
| `Main.dc.html`                                  | goals.summary · first-goal              |
| `goals.summary.saving.dc.html`                  | goals.summary · saving                  |
| `goals.summary.offline.dc.html`                 | goals.summary · offline                 |
| `goals.summary.build-failed.dc.html`            | goals.summary · build-failed            |
| `goals.summary.cannot-build.dc.html`            | goals.summary · cannot-build            |
| `goals.routine-built.dc.html`                   | goals.routine-built                     |
| `goals.routine-built.replaced-active.dc.html`   | goals.routine-built · replaced-active   |
| `goals.routine-built.undone.dc.html`            | goals.routine-built · undone            |
| `goals.routine-built.undo-failed.dc.html`       | goals.routine-built · undo-failed       |
| `goals.routine-built.undo-unavailable.dc.html`  | goals.routine-built · undo-unavailable  |
| `goals.routine-built.undo-other-active.dc.html` | goals.routine-built · undo-other-active |
| `goals.summary.stored-no-routine.dc.html`       | goals.summary · stored-no-routine       |
| `goals.summary.stored-with-routine.dc.html`     | goals.summary · stored-with-routine     |
| `goals.summary.changed-no-routine.dc.html`      | goals.summary · changed-no-routine      |
| `goals.summary.changed-with-routine.dc.html`    | goals.summary · changed-with-routine    |
| `goals.saved.build-offer.dc.html`               | goals.saved · build-offer               |
| `train.goal-no-routine.dc.html`                 | train.goal-no-routine                   |
| `train.goal-no-routine.building.dc.html`        | train.goal-no-routine · building        |
| `train.goal-no-routine.offline.dc.html`         | train.goal-no-routine · offline         |
| `train.goal-no-routine.failed.dc.html`          | train.goal-no-routine · failed          |
| `train.goal-no-routine.cannot-build.dc.html`    | train.goal-no-routine · cannot-build    |
| `train.no-routine.goal-set.dc.html`             | train.no-routine · goal-set             |
| `train.routine-built.dc.html`                   | train.routine-built                     |

## Which ticket builds which board

| Ticket                                                                                               | Boards                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [KEY-1151](https://linear.app/sojisoft/issue/KEY-1151) (Train)                                       | `train.goal-no-routine`, `train.goal-no-routine · building`, `train.goal-no-routine · offline`, `train.goal-no-routine · failed`, `train.goal-no-routine · cannot-build`, `train.no-routine · goal-set`, `train.routine-built`                                                                                                                                                                                |
| [KEY-1150](https://linear.app/sojisoft/issue/KEY-1150) (the end of the goal flow, the built routine) | `goals.summary · first-goal`, `goals.summary · saving`, `goals.summary · offline`, `goals.summary · build-failed`, `goals.summary · cannot-build`, `goals.summary · stored-no-routine`, `goals.summary · changed-no-routine`, `goals.routine-built`, `goals.routine-built · undone`, `goals.routine-built · undo-failed`, `goals.routine-built · undo-unavailable`, `goals.routine-built · undo-other-active` |
| [KEY-1152](https://linear.app/sojisoft/issue/KEY-1152) (a person with an active routine)             | `goals.summary · stored-with-routine`, `goals.summary · changed-with-routine`, `goals.saved · build-offer`, `goals.routine-built · replaced-active`                                                                                                                                                                                                                                                           |
| [KEY-1149](https://linear.app/sojisoft/issue/KEY-1149) (answers kept offline)                        | None of its own. It builds the "kept on this phone" behaviour of the `goals.summary · offline` note, a board KEY-1150 draws.                                                                                                                                                                                                                                                                                  |

## Choices approved as drawn

The choices were settled on 2026-12-05 by the orchestrator's recommendation, as Zee asked, and he approved the canvas with them. Each is on a note of `canvas.json` (`choices` and `more-choices`).

1. The built routine has its own screen at the end of the goal flow, and Done leads to Train. A build from a Train card stays on Train and shows a notice there.
2. The first goal button says Save goal and build my routine, with one line above it that says what Ki-Lo sets up and that it can be changed.
3. The routine names are short, with no comma and no days a week: Full body, Upper lower and full body, Upper lower, Lower upper, Upper lower and push pull legs, Push pull legs, Push pull legs and full body. The day names stay Upper, Lower, Full body, Push, Pull and Legs, with A and B for a repeat.
4. Building over an active routine has no confirm step. The earlier routine is kept under Routines and Undo makes it active again.
5. Undo stays on the built routine screen until the person leaves it. On Train the notice stays until the person leaves the Train tab, presses Undo or presses Edit routine. It is not the 5 second toast.
6. Offline at the end of the flow, the build waits for a connection, the main button is dimmed and the answers are kept on the phone.
7. The strings are as drawn. Four of them say my (Save goal and build my routine, Build my routine, Change my answers, Create my own routine), as the person's own words on a button.
8. Changed answers with no active routine are treated as a first goal. Saving also builds the week.
9. Train for a goal with no routine keeps the Routines button, and shows no body map card until there is a routine or a logged session.
10. A: the built routine is drawn as the assistant's routine card. B: every day on the built routine screen is open, with one line for each exercise. C: the built routine screen has no back button, and Done is the way out. D: a failed Undo and a failed build from a Train card are the danger toast with Try again, and a failed build at the end of the goal flow is an error banner that stays, with Try again and Not now. E: on `train.no-routine · goal-set`, Build my routine is the main button, with Create routine and Log a session anyway under it. F: the cannot build card on Train keeps Log a session as its quiet third button. G: after Undo the card stays, muted, with Undone as its title. H: when Undo can no longer be offered, the Undo button goes and one line takes its place. I: the example person has two focuses, so the example week is the balanced one.

Four more were settled on the same day, after the first round:

- Another routine made active since the build has its own board, `goals.routine-built · undo-other-active`, titled "was built from your goal".
- The cannot build card shows on Train only after Build my routine is pressed and refused.
- The Undone card says "is removed", and the words stay.
- There are six questions, as the app has.

If code and a board disagree, the board wins unless Zee has ruled otherwise.

## Decided after approval: Train's notice when Undo is refused (KEY-1160)

The boards draw `train.routine-built` only with Undo available. When a press on Undo there is refused, Train follows choice H and the two built routine boards that draw it, so both screens say the same thing for the same event. Settled on 2026-12-07 by the orchestrator's recommendation, as Zee asked ([KEY-1160](https://linear.app/sojisoft/issue/KEY-1160)). Zee can change it.

- The notice stays, with Edit routine. The Undo button goes and one line takes the place of the line under the title, and a screen reader hears that line.
- The routine was edited, a workout is in progress, or the earlier routine is gone: drawn as `goals.routine-built · undo-unavailable`. The title stays Your routine is set, and the line is `BUILT_ROUTINE_SCREEN.undoUnavailable`.
- Another routine was made active since the build: drawn as `goals.routine-built · undo-other-active`. The tile is the calendar in the secondary colour, the title is `describeBuiltFromGoal(name)`, and the line is `BUILT_ROUTINE_SCREEN.otherActive`.
- Nothing to undo still removes the notice with no line. A failed or offline Undo is still the danger toast with Try again, as choice D says.
- The notice still goes when the person leaves the Train tab or presses Edit routine.
