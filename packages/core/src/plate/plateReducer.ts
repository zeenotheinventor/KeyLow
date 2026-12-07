import {
  addToPlate,
  clearPlate,
  removePlateItem,
  replacePlateItem,
  restorePlate,
  setPlateQuantity,
} from "./plateItems";

import type { PlateItem, PlateNotFound, PlateTime } from "./types";

export type PlateState = {
  items: readonly PlateItem[];
  /** What the last clear took away, for Undo. */
  cleared: readonly PlateItem[];
  time: PlateTime;
  addCount: number;
  /** Foods a photo named that the catalogue does not have. They are never counted and never logged. */
  notFound: readonly PlateNotFound[];
  /** What the last clear took from `notFound`, for Undo. */
  clearedNotFound: readonly PlateNotFound[];
  /** Goes up on every `addFromPhoto`, so a screen can tell that a photo has just filled the plate. */
  photoAddCount: number;
};

export type PlateAction =
  | { type: "add"; item: PlateItem }
  | { type: "addFromPhoto"; items: readonly PlateItem[]; notFound: readonly PlateNotFound[] }
  | { type: "dismissNotFound"; key: string }
  | { type: "setQuantity"; key: string; text: string }
  | { type: "replace"; key: string; item: PlateItem }
  | { type: "remove"; key: string }
  | { type: "clear" }
  | { type: "restore" }
  | { type: "setTime"; time: PlateTime };

export const startingPlate = (time: PlateTime): PlateState => ({
  items: [],
  cleared: [],
  time,
  addCount: 0,
  notFound: [],
  clearedNotFound: [],
  photoAddCount: 0,
});

export function plateReducer(state: PlateState, action: PlateAction): PlateState {
  switch (action.type) {
    case "add":
      return {
        ...state,
        items: addToPlate(state.items, action.item),
        addCount: state.addCount + 1,
      };
    case "addFromPhoto":
      // A photo that gave nothing to add changes nothing, so it does not count as an add.
      return action.items.length === 0 && action.notFound.length === 0
        ? state
        : {
            ...state,
            items: action.items.reduce(addToPlate, state.items),
            notFound: [...state.notFound, ...action.notFound],
            addCount: state.addCount + 1,
            photoAddCount: state.photoAddCount + 1,
          };
    case "dismissNotFound":
      return { ...state, notFound: state.notFound.filter((entry) => entry.key !== action.key) };
    case "setQuantity":
      return { ...state, items: setPlateQuantity(state.items, action.key, action.text) };
    case "replace":
      return { ...state, items: replacePlateItem(state.items, action.key, action.item) };
    case "remove":
      return { ...state, items: removePlateItem(state.items, action.key) };
    case "clear":
      if (state.items.length === 0) {
        // Only not found entries to take: what an earlier clear kept stays, so one Undo brings back all of it.
        return state.notFound.length === 0
          ? state
          : {
              ...state,
              notFound: [],
              clearedNotFound: [...state.clearedNotFound, ...state.notFound],
            };
      }

      return {
        ...state,
        ...clearPlate(state.items),
        notFound: [],
        clearedNotFound: state.notFound,
      };
    case "restore":
      return {
        ...state,
        items: restorePlate(state.items, state.cleared),
        cleared: [],
        notFound: [...state.clearedNotFound, ...state.notFound],
        clearedNotFound: [],
      };
    case "setTime":
      return { ...state, time: action.time };
  }
}
