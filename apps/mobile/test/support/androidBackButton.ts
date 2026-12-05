import { act } from "@testing-library/react-native";
import { BackHandler } from "react-native";

type BackPressHandler = Parameters<typeof BackHandler.addEventListener>[1];

const handlers: BackPressHandler[] = [];

/** Records the Android back button's handlers, so a test can press it. Call it from `beforeEach`. */
export function spyOnAndroidBackButton(): void {
  handlers.length = 0;
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_eventName, handler) => {
    handlers.push(handler);
    return {
      remove: () => {
        handlers.splice(handlers.indexOf(handler), 1);
      },
    };
  });
}

/** Presses the Android back button. The handler registered last is asked first. Resolves whether one took it. */
export async function pressAndroidBackButton(): Promise<boolean> {
  let wasHandled = false;
  await act(() => {
    for (const handler of [...handlers].reverse()) {
      if (handler({ type: "hardwareBackPress", timeStamp: 0 }) === true) {
        wasHandled = true;
        return;
      }
    }
  });
  return wasHandled;
}
