import { act, render, screen } from "@testing-library/react-native";
import { setUpTests } from "react-native-reanimated";

import { compileFoodSearchStyles } from "./support/foodSearchStyles";
import * as stories from "../../components/FoodSearch/PlateSheet/PlateSheetContent/PlateSheetContent.stories";
import { storyStates } from "../../components/FoodSearch/PlateSheet/PlateSheetContent/storyStates";
import { ThemeProvider } from "../../lib/theme";
import { resetRouterMock } from "../support/expoRouterMock";
import { registerAppStyles } from "../support/nativeWindStyles";

import type { ComponentProps, ReactElement } from "react";

// The plate sheet's photo stories, drawn as Storybook draws them: each one fills the plate through
// `addFromPhoto` with made-up foods, so the story is what the boards show.

jest.mock(
  "expo-router",
  () => jest.requireActual<{ mockExpoRouter: unknown }>("../support/expoRouterMock").mockExpoRouter,
);
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));
jest.mock(
  "react-native-safe-area-context",
  () =>
    jest.requireActual<{ default: unknown }>("react-native-safe-area-context/jest/mock").default,
);
jest.mock("@gorhom/bottom-sheet", () =>
  jest
    .requireActual<{ mockBottomSheet: () => unknown }>("../support/sheetScrollViewMock")
    .mockBottomSheet(),
);

setUpTests();

const estimateLine = "Amounts are estimates from your photo. Check each one before you log.";
const Scene = stories.default.component;

async function renderStory(story: { args?: Partial<ComponentProps<typeof Scene>> }) {
  const scene: ReactElement = (
    <ThemeProvider fixedPreference="dark">
      <Scene {...stories.default.args} {...story.args} />
    </ThemeProvider>
  );
  await render(scene);
  await act(() => undefined);
}

describe("the plate sheet's photo stories", () => {
  let styles: string;

  beforeAll(async () => {
    styles = await compileFoodSearchStyles();
  });

  beforeEach(() => {
    registerAppStyles(styles);
    resetRouterMock();
  });

  it("should have a story for each state of the plate after a photo and no other", () => {
    const storyNames = Object.keys(stories)
      .filter((name) => name !== "default")
      .sort();

    expect(storyNames).toEqual([...storyStates].sort());
  });

  it("should draw FromPhoto as the plate · from-photo board: three estimates, the line, 460 kcal", async () => {
    await renderStory(stories.FromPhoto);

    expect(screen.getByText("3 foods")).toBeOnTheScreen();
    expect(screen.getAllByText("Estimate")).toHaveLength(3);
    expect(screen.getByText(estimateLine)).toBeOnTheScreen();
    expect(screen.getByText("460 kcal")).toBeOnTheScreen();
  });

  it("should draw AmountChanged with the rice at 200 g and no badge on it, and the line still there", async () => {
    await renderStory(stories.AmountChanged);

    expect(screen.getByLabelText("Amount of Test rice, g")).toHaveProp("value", "200");
    expect(screen.getAllByText("Estimate")).toHaveLength(2);
    expect(screen.getByText(estimateLine)).toBeOnTheScreen();
    expect(screen.getByText("484 kcal")).toBeOnTheScreen();
  });

  it("should draw NotFound with green sauce after the three foods, which stay three", async () => {
    await renderStory(stories.NotFound);

    expect(screen.getByText("green sauce")).toBeOnTheScreen();
    expect(screen.getByText("3 foods")).toBeOnTheScreen();
    expect(screen.getByText("460 kcal")).toBeOnTheScreen();
  });

  it("should draw AllNotFound with the row under 0 foods and nothing to log", async () => {
    await renderStory(stories.AllNotFound);

    expect(screen.getByText("0 foods")).toBeOnTheScreen();
    expect(screen.getByText("green sauce")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: /^Log foods?\b/ })).not.toBeOnTheScreen();
  });
});
