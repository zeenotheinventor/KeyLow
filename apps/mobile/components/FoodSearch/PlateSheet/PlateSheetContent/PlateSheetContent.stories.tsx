import { KeyLowProvider, keys } from "@keylow/api-client";
import { PLATE, TERMS_VERSION } from "@keylow/core/copy";
import { createClient } from "@supabase/supabase-js";
import { QueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { photoAllNotFound, photoMatchedItems, photoWithNotFound } from "./photoStoryItems";
import { PlateSheetContent } from "./PlateSheetContent";
import { PlateProvider, usePlate } from "../../../../lib/plate";
import { BottomSheet, ToastProvider } from "../../../ui";

import type { Database } from "@keylow/api-client";
import type { PhotoReadItem } from "@keylow/core/photoLog";
import type { Meta, StoryObj } from "@storybook/react-native";

// The stories fill the plate through `addFromPhoto`, with made-up foods, as the photo screen will. Switch the
// theme in the Storybook panel to see each one in dark and in light. Type in an amount to watch its badge go.
// The day's bars wait for their reads, which a story does not have, so the card shows the plate's own totals.

const pending = () => new Promise<Response>(() => undefined);
const client = createClient<Database>("http://localhost", "story-key", {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: pending },
});

function storyQueryClient(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: Infinity } },
  });
  queryClient.setQueryData(keys.profiles.termsAcceptance, {
    terms_accepted_at: "2026-10-15T09:30:00+00:00",
    terms_version: TERMS_VERSION,
  });

  return queryClient;
}

// Fills the plate once, from the photo, and then types a new amount into the second food if the story asks.
function SeededSheet({ photo, secondFoodAmount }: PlateSceneProps) {
  const { items, notFound, addFromPhoto, setQuantity } = usePlate();
  const hasFilled = useRef(false);
  const hasChanged = useRef(false);
  const secondFood = items[1];

  useEffect(() => {
    if (!hasFilled.current) {
      hasFilled.current = true;
      addFromPhoto(photo);
    }
  }, [photo, addFromPhoto]);

  useEffect(() => {
    if (secondFoodAmount !== undefined && secondFood !== undefined && !hasChanged.current) {
      hasChanged.current = true;
      setQuantity(secondFood.key, secondFoodAmount);
    }
  }, [secondFood, secondFoodAmount, setQuantity]);

  if (items.length === 0 && notFound.length === 0) {
    return null;
  }

  return (
    <PlateSheetContent
      context={{ day: "2026-10-15" }}
      isNow
      isTimePickerOpen={false}
      time="19:20"
      onClose={() => undefined}
      onOpenTime={() => undefined}
      onSearch={() => undefined}
    />
  );
}

type PlateSceneProps = {
  photo: readonly PhotoReadItem[];
  /** What to type into the second food's amount once the photo has filled the plate. */
  secondFoodAmount?: string;
};

function PlateScene(props: PlateSceneProps) {
  const [queryClient] = useState(storyQueryClient);

  return (
    <KeyLowProvider client={client} queryClient={queryClient}>
      <ToastProvider>
        <PlateProvider>
          <View className="flex-1">
            <BottomSheet open label={PLATE.title} snapPoints={["87%"]} onClose={() => undefined}>
              <SeededSheet {...props} />
            </BottomSheet>
          </View>
        </PlateProvider>
      </ToastProvider>
    </KeyLowProvider>
  );
}

const meta = {
  title: "FoodSearch/PlateSheetContent",
  component: PlateScene,
  args: { photo: photoMatchedItems },
} satisfies Meta<typeof PlateScene>;

export default meta;

type Story = StoryObj<typeof meta>;

// The `plate · from-photo` board: three foods, each with its Estimate badge, and the line above the rows.
export const FromPhoto: Story = {};

// The `plate · from-photo-amount-changed` board: the rice reads 200 g, so its badge is gone and the line stays for the other two.
export const AmountChanged: Story = { args: { secondFoodAmount: "200" } };

// The `plate · from-photo-not-found` board: green sauce after the foods, never counted.
export const NotFound: Story = { args: { photo: photoWithNotFound } };

// Every food in the photo was not found: the rows alone under "0 foods", with no Clear plate, totals, Time row or Log button.
export const AllNotFound: Story = { args: { photo: photoAllNotFound } };
