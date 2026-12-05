import { useBuildRoutineFromGoal } from "@keylow/api-client";
import {
  ASSISTANT_CARD_WORDS,
  BUILT_ROUTINE_SCREEN,
  TRAIN_GOAL_NO_ROUTINE,
  TRAIN_ROUTINE_BUILT_TITLE,
  describeRoutineActiveTitle,
} from "@keylow/core/copy";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo } from "react-native";

import type { TrainRoutineNotices } from "./types";

/** The notice that stays after a build: what it says, the state of its Undo, and what its two buttons do. */
type RoutineBuiltNotice = {
  title: string;
  subtitle: string;
  undoState: "available" | "busy";
  undo: () => void;
  /** Absent when the screen was given no way to open the editor. */
  edit: (() => void) | undefined;
};

type TrainRoutineBuild = {
  isBuilding: boolean;
  /** Whether the last build was refused, which the Train card says until the tab loses focus. */
  isCannotBuild: boolean;
  build: () => void;
  /** The notice of a routine just built, or null once it has gone. */
  notice: RoutineBuiltNotice | null;
};

type BuiltRoutine = { id: string; name: string };

/**
 * What the Build my routine buttons and the notice after them do, over the one `useBuildRoutineFromGoal` of
 * the Train screen. A build that is built shows the notice and a screen reader hears its title. It stays until
 * Undo answers `undone` (then a screen reader hears Undone) or `unavailable`, Edit routine is pressed or the
 * tab loses focus, which also ends the cannot build card. A build that did not go through, and an Undo that
 * did not, go to `notices` as a failure with a way to try again. No outcome is shown or logged beyond that, since
 * the reason of a refusal is never the screen's to say.
 *
 * A second press while the work is under way does nothing, so the work happens once, and Build does nothing
 * while the notice shows, since the home is then only waiting to read the routine it was just given.
 */
export function useTrainRoutineBuild({
  isFocused,
  notices,
  onEditRoutine,
}: {
  isFocused: boolean;
  notices: TrainRoutineNotices | undefined;
  onEditRoutine: ((routineId: string) => boolean) | undefined;
}): TrainRoutineBuild {
  const goalRoutine = useBuildRoutineFromGoal();
  const [built, setBuilt] = useState<BuiltRoutine | null>(null);
  // What `built` holds now, for the work a toast keeps: its Try again is the function of the render it was shown
  // in, so it must read this and never the `built` of that render.
  const builtNow = useRef<BuiltRoutine | null>(null);
  const showBuilt = (next: BuiltRoutine | null) => {
    builtNow.current = next;
    setBuilt(next);
  };
  const [isCannotBuild, setIsCannotBuild] = useState(false);
  const isBuildPending = useRef(false);
  const isUndoPending = useRef(false);
  const isFocusedNow = useRef(isFocused);

  useEffect(() => {
    isFocusedNow.current = isFocused;
  }, [isFocused]);

  // A clear made while rendering (the tab lost focus) reaches the ref here.
  useEffect(() => {
    builtNow.current = built;
  }, [built]);

  // The notice and the cannot build card live until the person leaves the tab, or a screen is pushed over it.
  if (!isFocused && (built !== null || isCannotBuild)) {
    setBuilt(null);
    setIsCannotBuild(false);
  }

  const showFailure = (message: string, retry: () => void) => {
    notices?.onFailure({ message, retry });
  };

  const undo = () => {
    if (isUndoPending.current) {
      return;
    }
    isUndoPending.current = true;
    void goalRoutine
      .undo()
      .then((outcome) => {
        switch (outcome.kind) {
          case "undone":
            showBuilt(null);
            AccessibilityInfo.announceForAccessibility(ASSISTANT_CARD_WORDS.undoneTitle);
            break;
          case "failed":
          case "offline":
            showFailure(BUILT_ROUTINE_SCREEN.undoFailed, undo);
            break;
          case "unavailable":
          case "nothing_to_undo":
            showBuilt(null);
            break;
        }
      })
      .finally(() => {
        isUndoPending.current = false;
      });
  };

  const build = () => {
    if (isBuildPending.current || builtNow.current !== null) {
      return;
    }
    isBuildPending.current = true;
    void goalRoutine
      .build()
      .then((outcome) => {
        switch (outcome.kind) {
          case "built":
            // The person left the tab while it built: the routine is made, and Train shows it on their return.
            if (isFocusedNow.current) {
              showBuilt({ id: outcome.routine.id, name: outcome.routine.name });
              setIsCannotBuild(false);
              AccessibilityInfo.announceForAccessibility(TRAIN_ROUTINE_BUILT_TITLE);
            }
            break;
          case "cannot_build":
            if (isFocusedNow.current) {
              setIsCannotBuild(true);
            }
            break;
          case "failed":
          case "no_goal":
          case "offline":
            showFailure(TRAIN_GOAL_NO_ROUTINE.buildFailed, build);
            break;
        }
      })
      .finally(() => {
        isBuildPending.current = false;
      });
  };

  return {
    isBuilding: goalRoutine.isBuilding,
    isCannotBuild,
    build,
    notice:
      built === null
        ? null
        : {
            title: TRAIN_ROUTINE_BUILT_TITLE,
            subtitle: describeRoutineActiveTitle(built.name),
            undoState: goalRoutine.isUndoing ? "busy" : "available",
            undo,
            edit:
              onEditRoutine === undefined
                ? undefined
                : () => {
                    if (onEditRoutine(built.id)) {
                      showBuilt(null);
                    }
                  },
          },
  };
}
