import { PHOTO_CAMERA_PERMISSION, PHOTO_SCREEN } from "@keylow/core/copy";
import { render, screen, userEvent, within } from "@testing-library/react-native";

import { CameraPermissionPrompt } from "../../components/BarcodeScanner/CameraPermissionPrompt";
import { LookupProgress } from "../../components/BarcodeScanner/ScanResult/LookupProgress";
import { ThemeProvider } from "../../lib/theme";

import type { ReactNode } from "react";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

// The kit's icons read the theme, which the app's root provides.
function DarkTheme({ children }: { children: ReactNode }) {
  return <ThemeProvider fixedPreference="dark">{children}</ThemeProvider>;
}

const noop = () => undefined;

describe("CameraPermissionPrompt with words of its own", () => {
  it("should show the words it is given in place of the barcode scanner's", async () => {
    await render(
      <CameraPermissionPrompt
        canAskAgain
        onAllowCamera={noop}
        onOpenSettings={noop}
        words={PHOTO_CAMERA_PERMISSION.ask}
      />,
      { wrapper: DarkTheme },
    );

    expect(screen.getByRole("heading", { name: "Camera access" })).toBeOnTheScreen();
    expect(screen.getByText(PHOTO_CAMERA_PERMISSION.ask.body)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Allow camera" })).toBeOnTheScreen();
  });

  it("should draw a quiet second action under the first and press it on its own", async () => {
    const onSearchInstead = jest.fn();
    const onOpenSettings = jest.fn();
    const user = userEvent.setup();
    await render(
      <CameraPermissionPrompt
        canAskAgain={false}
        onAllowCamera={noop}
        onOpenSettings={onOpenSettings}
        secondaryAction={{
          label: PHOTO_CAMERA_PERMISSION.denied.searchInsteadAction,
          onPress: onSearchInstead,
        }}
        words={PHOTO_CAMERA_PERMISSION.denied}
      />,
      { wrapper: DarkTheme },
    );

    await user.press(screen.getByRole("button", { name: "Search instead" }));

    expect(onSearchInstead).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).not.toHaveBeenCalled();
  });

  it("should draw only the barcode scanner's words and one button without the new props", async () => {
    await render(
      <CameraPermissionPrompt canAskAgain onAllowCamera={noop} onOpenSettings={noop} />,
      {
        wrapper: DarkTheme,
      },
    );

    expect(screen.getByRole("heading", { name: "Camera access" })).toBeOnTheScreen();
    expect(screen.queryByText(PHOTO_CAMERA_PERMISSION.ask.body)).not.toBeOnTheScreen();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});

describe("LookupProgress with a detail line", () => {
  it("should say the status and its detail together as one status", async () => {
    await render(
      <LookupProgress detail={PHOTO_SCREEN.readingWait} message={PHOTO_SCREEN.reading} />,
      { wrapper: DarkTheme },
    );

    const status = screen.getByRole("status");
    expect(within(status).getByText(PHOTO_SCREEN.reading)).toBeOnTheScreen();
    expect(within(status).getByText(PHOTO_SCREEN.readingWait)).toBeOnTheScreen();
  });

  it("should draw no detail line without one", async () => {
    await render(<LookupProgress message={PHOTO_SCREEN.reading} />, { wrapper: DarkTheme });

    expect(screen.getByRole("status")).toHaveTextContent(PHOTO_SCREEN.reading);
    expect(screen.queryByText(PHOTO_SCREEN.readingWait)).not.toBeOnTheScreen();
  });
});
