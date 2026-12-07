import { render, screen, within } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import { setUpTests } from "react-native-reanimated";

import { GroupedList, PlateRow } from "../../components/ui";
import { ThemeProvider } from "../../lib/theme";
import { compileKitStyles } from "../support/kitStyles";
import { registerAppStyles } from "../support/nativeWindStyles";
import { resolvedColor } from "../support/themeColor";
import { viewsDrawn } from "../support/viewsDrawn";

import type { PlateRowProps } from "../../components/ui";
import type { ThemeScheme } from "@keylow/tokens";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

setUpTests();

// The chicken row of the `plate · from-photo` board.
const chicken: PlateRowProps = {
  name: "Chicken breast, grilled",
  energy: "222",
  macros: { protein: "48", carbs: "0", fat: "3.3", description: "" },
  amountText: "150",
  unitWord: "g",
  unitsWord: "g",
  onAmountChange: () => undefined,
  onOpen: () => undefined,
  onRemove: () => undefined,
};

const estimate = { badge: "Estimate", amountNameSuffix: ", estimate from your photo" };

async function renderRow(props: Partial<PlateRowProps> = {}, scheme: ThemeScheme = "dark") {
  await render(
    <ThemeProvider fixedPreference={scheme}>
      <GroupedList hidesTitle title="Foods on your plate">
        <PlateRow {...chicken} {...props} />
      </GroupedList>
    </ThemeProvider>,
  );
}

describe("PlateRow with an estimate", () => {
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

  describe("when the row is an estimate", () => {
    it("should show the badge word", async () => {
      await renderRow({ estimate });

      expect(screen.getByText("Estimate")).toBeOnTheScreen();
    });

    it("should end the amount field's name with the suffix", async () => {
      await renderRow({ estimate });

      expect(
        screen.getByLabelText("Amount of Chicken breast, grilled, g, estimate from your photo"),
      ).toBeOnTheScreen();
    });

    it("should draw the badge as an outlined neutral status under the amount field", async () => {
      await renderRow({ estimate });

      expect(viewsDrawn({ height: 20, borderColor: resolvedColor("dark", "border") })).toHaveLength(
        1,
      );
      expect(screen.getByText("Estimate")).toHaveStyle({
        color: resolvedColor("dark", "text-secondary"),
      });
    });

    it("should put the badge in the amount field's column, pushed to the right end with a gap above it", async () => {
      await renderRow({ estimate });

      const amountName = "Amount of Chicken breast, grilled, g, estimate from your photo";
      const holdingBadge = (nodes: ReturnType<typeof viewsDrawn>) =>
        nodes.filter((node) => within(node).queryByText("Estimate") !== null);
      const columnsWithAmountAndBadge = holdingBadge(viewsDrawn({ width: 112 })).filter(
        (node) => within(node).queryByLabelText(amountName) !== null,
      );

      expect(columnsWithAmountAndBadge).toHaveLength(1);
      // The badge sets its own align-self, which beats a parent's align-items, so the wrapper is a row
      // that pushes the badge to the end along its main axis.
      expect(
        holdingBadge(
          viewsDrawn({ flexDirection: "row", justifyContent: "flex-end", marginTop: 4 }),
        ),
      ).toHaveLength(1);
    });

    it("should keep the row's other names as they are", async () => {
      await renderRow({ estimate });

      expect(
        screen.getByRole("button", {
          name: "Chicken breast, grilled, 150 g, 222 kilocalories, change amount or unit",
        }),
      ).toBeOnTheScreen();
      expect(
        screen.getByRole("button", { name: "Remove Chicken breast, grilled from your plate" }),
      ).toBeOnTheScreen();
    });
  });

  describe("when the row is not an estimate", () => {
    it("should show no badge and leave the amount field's name as it was", async () => {
      await renderRow();

      expect(screen.queryByText("Estimate")).not.toBeOnTheScreen();
      expect(screen.getByLabelText("Amount of Chicken breast, grilled, g")).toBeOnTheScreen();
      expect(screen.queryByLabelText(/estimate from your photo/)).not.toBeOnTheScreen();
    });
  });
});
