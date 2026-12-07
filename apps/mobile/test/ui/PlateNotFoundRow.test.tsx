import { themes } from "@keylow/tokens";
import { render, screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo, Dimensions } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { GroupedList, PlateNotFoundRow } from "../../components/ui";
import { ThemeProvider } from "../../lib/theme";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { resolvedColor } from "../support/themeColor";
import { viewsDrawn } from "../support/viewsDrawn";

import type { PlateNotFoundRowProps } from "../../components/ui";
import type { ThemeScheme } from "@keylow/tokens";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

setUpTests();

// The green sauce row of the `plate · from-photo-not-found` board.
const greenSauce: PlateNotFoundRowProps = {
  words: "green sauce",
  line: "Not found, so not on your plate",
  searchLabel: "Search for it",
  searchName: "Search for green sauce",
  dismissName: "Dismiss green sauce",
  onSearch: () => undefined,
  onDismiss: () => undefined,
};

function renderRow(props: Partial<PlateNotFoundRowProps> = {}, scheme: ThemeScheme = "dark") {
  return render(
    <ThemeProvider fixedPreference={scheme}>
      <GroupedList hidesTitle title="Foods on your plate">
        <PlateNotFoundRow {...greenSauce} {...props} />
      </GroupedList>
    </ThemeProvider>,
  );
}

// An icon beside words is a decoration, which has no role to query by, so it is found by its size and stroke colour.
function iconsDrawn(size: number, color: string) {
  return (
    screen.root?.queryAll(
      (node) =>
        typeof node.type === "string" && node.props.width === size && node.props.stroke === color,
    ) ?? []
  );
}

describe("PlateNotFoundRow", () => {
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

  describe("the words", () => {
    it("should show the words from the photo, the line under them and the search button's label", async () => {
      await renderRow();

      expect(screen.getByText("green sauce")).toBeOnTheScreen();
      expect(screen.getByText("Not found, so not on your plate")).toBeOnTheScreen();
      expect(screen.getByText("Search for it")).toBeOnTheScreen();
    });
  });

  describe("the buttons", () => {
    it("should name the search button for the food and call onSearch once when it is pressed", async () => {
      const onSearch = jest.fn();
      const user = userEvent.setup();
      await renderRow({ onSearch });

      await user.press(screen.getByRole("button", { name: "Search for green sauce" }));

      expect(onSearch).toHaveBeenCalledTimes(1);
    });

    it("should name the dismiss button for the food and call onDismiss once when it is pressed", async () => {
      const onDismiss = jest.fn();
      const user = userEvent.setup();
      await renderRow({ onDismiss });

      await user.press(screen.getByRole("button", { name: "Dismiss green sauce" }));

      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it("should stop both buttons responding when it is disabled", async () => {
      const onSearch = jest.fn();
      const onDismiss = jest.fn();
      const user = userEvent.setup();
      await renderRow({ disabled: true, onSearch, onDismiss });

      await user.press(screen.getByRole("button", { name: "Search for green sauce" }));
      await user.press(screen.getByRole("button", { name: "Dismiss green sauce" }));

      expect(onSearch).not.toHaveBeenCalled();
      expect(onDismiss).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Search for green sauce" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Dismiss green sauce" })).toBeDisabled();
    });

    it("should dim the words to 40 percent when it is disabled", async () => {
      await renderRow({ disabled: true });

      expect(screen.getByText("green sauce").parent).toHaveStyle({
        opacity: Math.fround(0.4),
      });
    });

    it("should not dim the words when it is enabled", async () => {
      await renderRow();

      expect(screen.getByText("green sauce").parent).not.toHaveStyle({
        opacity: Math.fround(0.4),
      });
    });
  });

  describe("the warning", () => {
    it("should write the line in orange in dark", async () => {
      await renderRow();

      expect(screen.getByText("Not found, so not on your plate")).toHaveStyle({
        color: resolvedColor("dark", "warning-ink"),
      });
    });

    it("should write the line in ink in light, where orange is too faint for text", async () => {
      await renderRow({}, "light");

      expect(screen.getByText("Not found, so not on your plate")).toHaveStyle({
        color: resolvedColor("light", "warning-ink"),
      });
      expect(themes.light["warning-ink"]).not.toBe(themes.light.warning);
    });

    it("should keep the SearchX icon in the warning colour in dark", async () => {
      await renderRow();

      expect(iconsDrawn(14, themes.dark.warning).length).toBeGreaterThan(0);
    });

    it("should keep the SearchX icon in the warning colour in light", async () => {
      await renderRow({}, "light");

      expect(iconsDrawn(14, themes.light.warning).length).toBeGreaterThan(0);
    });
  });

  describe("at a large text size", () => {
    it("should wrap, so the buttons drop under the words instead of squeezing them", async () => {
      await renderRow();

      expect(viewsDrawn({ flexWrap: "wrap", justifyContent: "flex-end" })).toHaveLength(1);
    });

    // The room the words need grows with the text, so the basis is 80 points at normal text and grows with the font scale.
    it.each([
      { fontScale: 1, basis: 80 },
      { fontScale: 1.35, basis: 108 },
      { fontScale: 2, basis: 160 },
    ])(
      "should give the words a $basis point basis they grow from at font scale $fontScale",
      async ({ fontScale, basis }) => {
        jest
          .spyOn(Dimensions, "get")
          .mockReturnValue({ width: 360, height: 800, scale: 2.625, fontScale });
        await renderRow();

        const wordsBlocks = viewsDrawn({ flexBasis: basis, flexGrow: 1 }).filter(
          (node) => within(node).queryByText("green sauce") !== null,
        );

        expect(wordsBlocks).toHaveLength(1);
      },
    );

    // On Android a words block that may shrink is squeezed in place and the row never wraps (measured at font scale 2).
    it("should not let the words shrink, so the row wraps instead", async () => {
      await renderRow();

      const wordsBlocks = viewsDrawn({ flexShrink: 0, flexGrow: 1 }).filter(
        (node) => within(node).queryByText("green sauce") !== null,
      );

      expect(wordsBlocks).toHaveLength(1);
    });

    it("should keep the two buttons together in a group that does not shrink", async () => {
      await renderRow();

      const group = viewsDrawn({
        flexDirection: "row",
        flexShrink: 0,
        alignItems: "center",
      }).filter(
        (node) =>
          within(node).queryByRole("button", { name: "Search for green sauce" }) !== null &&
          within(node).queryByRole("button", { name: "Dismiss green sauce" }) !== null,
      );

      expect(group).toHaveLength(1);
    });
  });

  describe("its place in the list", () => {
    it("should have a hairline above it only when another row comes before it", async () => {
      await render(
        <ThemeProvider fixedPreference="dark">
          <GroupedList hidesTitle title="Foods on your plate">
            <PlateNotFoundRow {...greenSauce} />
            <PlateNotFoundRow {...greenSauce} words="mystery relish" />
          </GroupedList>
        </ThemeProvider>,
      );

      expect(viewsDrawn({ borderTopWidth: 1 })).toHaveLength(1);
    });
  });
});
