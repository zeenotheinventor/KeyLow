import { render } from "@testing-library/react-native";
import { createRef } from "react";
import { TextInput } from "react-native";

import { SearchField } from "../../components/ui";
import { ThemeProvider } from "../../lib/theme";

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: { getItem: () => Promise.resolve(null), setItem: () => Promise.resolve() },
}));

describe("SearchField given a ref", () => {
  it("should hand the ref the field's own input, so focus() moves the cursor into the field", async () => {
    // Jest's text input holds a mock for `focus` that keeps its calls from one test to the next, so they are cleared.
    const focusInput = jest.spyOn(TextInput.prototype, "focus");
    focusInput.mockClear();
    const ref = createRef<TextInput>();
    await render(
      <ThemeProvider fixedPreference="dark">
        <SearchField
          ref={ref}
          label="Search foods"
          placeholder="Search for a food"
          value=""
          onChangeText={() => undefined}
        />
      </ThemeProvider>,
    );

    ref.current?.focus();

    expect(focusInput).toHaveBeenCalledTimes(1);
  });
});
