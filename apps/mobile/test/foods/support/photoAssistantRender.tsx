import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, userEvent } from "@testing-library/react-native";

import { PhotoCapture } from "../../../components/PhotoCapture";
import { ToastProvider } from "../../../components/ui";
import { ThemeProvider } from "../../../lib/theme";

import type { ReactNode } from "react";

const queryClient = new QueryClient();

function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider fixedPreference="dark">
        <ToastProvider>{children}</ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export async function renderPhotoScreenWithAssistant() {
  const onFoods = jest.fn();
  const onSearchInstead = jest.fn();
  const onLeave = jest.fn();
  const user = userEvent.setup();
  const view = await render(
    <PhotoCapture onFoods={onFoods} onLeave={onLeave} onSearchInstead={onSearchInstead} />,
    { wrapper: Providers },
  );
  return { user, onFoods, onSearchInstead, onLeave, ...view };
}
