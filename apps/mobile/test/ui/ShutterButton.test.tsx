import { render, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { ShutterButton } from "../../components/ui";
import { ThemeProvider } from "../../lib/theme";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { resolvedColor } from "../support/themeColor";
import { viewsDrawn } from "../support/viewsDrawn";

import type { ShutterButtonProps } from "../../components/ui";
import type { ThemeScheme } from "@keylow/tokens";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

setUpTests();

function renderShutter(props: Partial<ShutterButtonProps> = {}, scheme: ThemeScheme = "dark") {
  return render(
    <ThemeProvider fixedPreference={scheme}>
      <ShutterButton label="Take photo" onPress={() => undefined} {...props} />
    </ThemeProvider>,
  );
}

describe("ShutterButton", () => {
  let kitStyles: string;

  beforeAll(async () => {
    kitStyles = await compileKitStyles();
  });

  beforeEach(() => {
    jest.useFakeTimers();
    registerAppStyles(kitStyles);
    jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe("what it says", () => {
    it("should be a button named by its label and show no words", async () => {
      await renderShutter();

      expect(screen.getByRole("button", { name: "Take photo" })).toBeOnTheScreen();
      expect(screen.queryByText("Take photo")).not.toBeOnTheScreen();
    });
  });

  describe("pressing", () => {
    it("should call onPress once per press", async () => {
      const onPress = jest.fn();
      const user = userEvent.setup();
      await renderShutter({ onPress });

      await user.press(screen.getByRole("button", { name: "Take photo" }));

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it("should not call onPress when it is disabled", async () => {
      const onPress = jest.fn();
      const user = userEvent.setup();
      await renderShutter({ disabled: true, onPress });

      await user.press(screen.getByRole("button", { name: "Take photo" }));

      expect(onPress).not.toHaveBeenCalled();
    });

    it("should be announced as disabled when it is disabled", async () => {
      await renderShutter({ disabled: true });

      expect(screen.getByRole("button", { name: "Take photo" })).toBeDisabled();
    });
  });

  describe("what it looks like", () => {
    it("should be a 72 point circle with a 3 point accent ring", async () => {
      await renderShutter();

      expect(
        viewsDrawn({
          height: 72,
          width: 72,
          borderRadius: 999,
          borderWidth: 3,
          borderColor: resolvedColor("dark", "accent"),
        }),
      ).toHaveLength(1);
    });

    it("should draw an accent disc 56 points across inside the ring", async () => {
      await renderShutter();

      expect(
        viewsDrawn({
          height: 56,
          width: 56,
          borderRadius: 999,
          backgroundColor: resolvedColor("dark", "accent"),
        }),
      ).toHaveLength(1);
    });

    it("should draw the ring and the disc in the light accent in light", async () => {
      await renderShutter({}, "light");

      expect(
        viewsDrawn({ height: 56, width: 56, backgroundColor: resolvedColor("light", "accent") }),
      ).toHaveLength(1);
      expect(
        viewsDrawn({ height: 72, width: 72, borderColor: resolvedColor("light", "accent") }),
      ).toHaveLength(1);
    });

    it("should dim to 40 percent when it is disabled", async () => {
      await renderShutter({ disabled: true });

      expect(screen.getByRole("button", { name: "Take photo" })).toHaveStyle({
        opacity: Math.fround(0.4),
      });
    });

    it("should not dim when it is enabled", async () => {
      await renderShutter();

      expect(screen.getByRole("button", { name: "Take photo" })).not.toHaveStyle({
        opacity: Math.fround(0.4),
      });
    });
  });
});
