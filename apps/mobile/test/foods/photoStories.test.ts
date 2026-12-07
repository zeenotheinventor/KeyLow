import * as stories from "../../components/PhotoCapture/PhotoCaptureView/PhotoCaptureView.stories";
import { storyStates } from "../../components/PhotoCapture/PhotoCaptureView/storyStates";

// The stories import the theme, which reads the saved Appearance setting.
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

describe("the photo screen's stories", () => {
  it("should have a story for each board and no other", () => {
    const names = Object.keys(stories)
      .filter((name) => name !== "default")
      .sort();

    expect(names).toEqual([...storyStates].sort());
  });
});
