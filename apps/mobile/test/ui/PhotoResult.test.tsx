import { themes } from "@keylow/tokens";
import { render, screen, userEvent, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { PhotoResult } from "../../components/ui";
import { ThemeProvider } from "../../lib/theme";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { resolvedColor } from "../support/themeColor";
import { viewsDrawn } from "../support/viewsDrawn";

import type { PhotoResultProps } from "../../components/ui";
import type { ThemeScheme } from "@keylow/tokens";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

setUpTests();

// The words of the `photo.result · no-food` board, as a sample. The component takes whatever words it is given.
const noFood: PhotoResultProps = {
  icon: "SearchX",
  tone: "neutral",
  title: "No food found in the photo",
  lines: ["Take another photo with the food in view, or search for what you ate."],
  mainAction: { label: "Try again", onPress: () => undefined },
  quietAction: { label: "Search instead", onPress: () => undefined },
  announce: "status",
};

function renderResult(props: Partial<PhotoResultProps> = {}, scheme: ThemeScheme = "dark") {
  return render(
    <ThemeProvider fixedPreference={scheme}>
      <PhotoResult {...noFood} {...props} />
    </ThemeProvider>,
  );
}

describe("PhotoResult", () => {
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
    it("should show the title as a heading and the line under it", async () => {
      await renderResult();

      expect(screen.getByRole("heading", { name: "No food found in the photo" })).toBeOnTheScreen();
      expect(
        screen.getByText("Take another photo with the food in view, or search for what you ate."),
      ).toBeOnTheScreen();
    });

    it("should show both lines when it is given two", async () => {
      await renderResult({
        lines: ["Reading a photo needs a connection. Nothing was sent.", "You can still search."],
      });

      expect(
        screen.getByText("Reading a photo needs a connection. Nothing was sent."),
      ).toBeOnTheScreen();
      expect(screen.getByText("You can still search.")).toBeOnTheScreen();
    });
  });

  describe("being announced", () => {
    it("should be a polite status that reads the title and the lines together", async () => {
      await renderResult({ announce: "status" });

      const status = screen.getByRole("status");

      expect(status).toHaveProp("aria-live", "polite");
      expect(status).toHaveTextContent(/No food found in the photo.*Take another photo/);
      expect(screen.queryByRole("alert")).not.toBeOnTheScreen();
    });

    it("should be an alert when it is told to announce one", async () => {
      await renderResult({ announce: "alert" });

      expect(screen.getByRole("alert")).toHaveTextContent(/No food found in the photo/);
      expect(screen.queryByRole("status")).not.toBeOnTheScreen();
    });

    it("should be an assertive live region when it is an alert, so TalkBack announces it", async () => {
      await renderResult({ announce: "alert" });

      expect(screen.getByRole("alert")).toHaveProp("aria-live", "assertive");
    });

    it("should keep the buttons outside the announcement, where a screen reader can reach them", async () => {
      await renderResult({ announce: "alert" });

      expect(screen.getByRole("alert")).not.toHaveTextContent("Try again");
      expect(screen.getByRole("button", { name: "Try again" })).toBeOnTheScreen();
    });
  });

  describe("the actions", () => {
    it("should call the main action's callback once when it is pressed", async () => {
      const onPress = jest.fn();
      const user = userEvent.setup();
      await renderResult({ mainAction: { label: "Try again", onPress } });

      await user.press(screen.getByRole("button", { name: "Try again" }));

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it("should call the quiet action's callback once when it is pressed", async () => {
      const onPress = jest.fn();
      const user = userEvent.setup();
      await renderResult({ quietAction: { label: "Search instead", onPress } });

      await user.press(screen.getByRole("button", { name: "Search instead" }));

      expect(onPress).toHaveBeenCalledTimes(1);
    });

    it("should have no quiet action when none is given", async () => {
      await renderResult({ quietAction: undefined });

      expect(screen.getByRole("button", { name: "Try again" })).toBeOnTheScreen();
      expect(screen.getAllByRole("button")).toHaveLength(1);
    });

    it("should draw both actions as 52 point large buttons", async () => {
      await renderResult();

      expect(screen.getByRole("button", { name: "Try again" })).toHaveStyle({ height: 52 });
      expect(screen.getByRole("button", { name: "Search instead" })).toHaveStyle({ height: 52 });
    });

    it("should draw the main action in the accent and the quiet one with no fill", async () => {
      await renderResult();

      expect(screen.getByRole("button", { name: "Try again" })).toHaveStyle({
        backgroundColor: resolvedColor("dark", "accent"),
      });
      expect(screen.getByRole("button", { name: "Search instead" })).not.toHaveStyle({
        backgroundColor: resolvedColor("dark", "accent"),
      });
    });
  });

  describe("the tile", () => {
    const tile = () => viewsDrawn({ height: 56, width: 56 });

    it("should be a 56 point tile on the raised surface in the neutral tone", async () => {
      await renderResult({ tone: "neutral" });

      expect(tile()).toHaveLength(1);
      expect(tile()[0]).toHaveStyle({ backgroundColor: resolvedColor("dark", "surface-raised") });
    });

    it("should be on the muted danger fill in the danger tone", async () => {
      await renderResult({ tone: "danger" });

      expect(tile()[0]).toHaveStyle({ backgroundColor: themes.dark["danger-muted"] });
    });

    it("should be on the muted danger fill of the light theme in light", async () => {
      await renderResult({ tone: "danger" }, "light");

      expect(tile()[0]).toHaveStyle({ backgroundColor: themes.light["danger-muted"] });
    });

    it("should default to the neutral tone", async () => {
      await renderResult({ tone: undefined });

      expect(tile()[0]).toHaveStyle({ backgroundColor: resolvedColor("dark", "surface-raised") });
    });
  });

  describe("the icon", () => {
    // The icon is a decoration with no role, so it is found by its size and stroke colour.
    function iconsDrawn(color: string) {
      return (
        screen.root?.queryAll(
          (node) =>
            typeof node.type === "string" && node.props.width === 32 && node.props.stroke === color,
        ) ?? []
      );
    }

    it("should be drawn in the danger colour in the danger tone", async () => {
      await renderResult({ tone: "danger" });

      expect(iconsDrawn(themes.dark.danger).length).toBeGreaterThan(0);
      expect(iconsDrawn(themes.dark["text-muted"])).toHaveLength(0);
    });

    it("should be drawn in the muted text colour in the neutral tone", async () => {
      await renderResult({ tone: "neutral" });

      expect(iconsDrawn(themes.dark["text-muted"]).length).toBeGreaterThan(0);
      expect(iconsDrawn(themes.dark.danger)).toHaveLength(0);
    });
  });

  describe("when the text is too large to fit", () => {
    const scrollViews = () => screen.root?.queryAll((node) => node.type === "RCTScrollView") ?? [];

    it("should sit in a scroll view that does not bounce when the content fits", async () => {
      await renderResult();

      expect(scrollViews()).toHaveLength(1);
      expect(scrollViews()[0]).toHaveProp("alwaysBounceVertical", false);
    });

    it("should keep the title, the lines and both buttons inside the scroll view", async () => {
      await renderResult();

      const holdingEverything = scrollViews().filter(
        (node) =>
          within(node).queryByRole("heading") !== null &&
          within(node).queryByRole("button", { name: "Try again" }) !== null &&
          within(node).queryByRole("button", { name: "Search instead" }) !== null,
      );

      expect(holdingEverything).toHaveLength(1);
    });

    it("should grow its content to fill the scroll view, centred, with the 96 point lift", async () => {
      await renderResult();

      expect(scrollViews()[0]).toHaveProp(
        "contentContainerStyle",
        expect.objectContaining({
          flexGrow: 1,
          justifyContent: "center",
          alignItems: "center",
          paddingBottom: 96,
          paddingLeft: 32,
          paddingRight: 32,
        }),
      );
    });
  });

  describe("the layout", () => {
    it("should keep the words 32 points from each side and fill the space it is given", async () => {
      await renderResult();

      const [scrollView] = screen.root?.queryAll((node) => node.type === "RCTScrollView") ?? [];

      expect(scrollView).toHaveStyle({ flexGrow: 1 });
      expect(scrollView).toHaveProp(
        "contentContainerStyle",
        expect.objectContaining({ paddingLeft: 32, paddingRight: 32, rowGap: 8 }),
      );
    });
  });
});
