import {
  ADD_INGREDIENT,
  LOG_SEARCH,
  PHOTO_CAMERA_BUTTON_NAME,
  SEARCH_GROUP_HEADINGS,
  SEARCH_LAUNCHER,
} from "@keylow/core/copy";
import { vars } from "nativewind";
import { useCallback, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IngredientSearchResults } from "./IngredientSearchResults";
import { LogPlateButton } from "./LogPlateButton";
import { LogPlateStrip } from "./LogPlateStrip";
import { LogSearchResults } from "./LogSearchResults";
import { OwnFoodResults } from "./OwnFoodResults";
import { PhotoFirstUse } from "./PhotoFirstUse";
import { PlateOpensAfterPhoto, PlateSheet, PlateSheetChip } from "./PlateSheet";
import { ScrollingResults } from "./ScrollingResults";
import { SearchResults } from "./SearchResults";
import { useFocusSearchWhenRequested, usePhotoEntry } from "../../lib/photoLog";
import { IconButton, SearchField, SheetHeader } from "../ui";

import type { FoodSearchProps } from "./types";
import type { TextInput } from "react-native";

const WORDING = {
  all: { title: "Find food", autoFocus: true },
  own: { title: SEARCH_GROUP_HEADINGS.yours.title, autoFocus: false },
} as const;

/**
 * The full-screen food search sheet: a header with close and create, the results scrolling above a
 * search field docked at the bottom, and the field's scan control. For `scope="own"` it is titled
 * "Your foods" and lists the user's own foods, and the cursor stays out of the field because the list
 * is what the user came for. With an `ingredient` it is titled "Add ingredient" and finds a food for a
 * recipe: no create control, and every row opens the amount step. The scan control is the same in every mode.
 * In log mode the bars under the header show the day with the plate, every plus puts food on the plate, the
 * plate chip in the header opens Your plate to edit it, and Log food(s) beside the field writes it.
 */
export function FoodSearch(props: FoodSearchProps) {
  const { initialQuery, onClose, onOpenFood, onScanBarcode } = props;
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState(initialQuery ?? "");
  const scope = props.scope ?? "all";
  const isIngredient = props.ingredient !== undefined;
  const logging = props.logging;
  const { title, autoFocus } = WORDING[scope];
  const [isPlateOpen, setIsPlateOpen] = useState(false);
  const photoEntry = usePhotoEntry();
  // The camera is a way to fill the plate, so it is only in Log food.
  const isPhotoOffered = logging !== undefined && photoEntry.canOffer;
  const searchFieldRef = useRef<TextInput>(null);
  useFocusSearchWhenRequested(searchFieldRef);
  const clearQuery = useCallback(() => {
    setQuery("");
  }, []);
  const openPlate = useCallback(() => {
    setIsPlateOpen(true);
  }, []);
  const closePlate = useCallback(() => {
    setIsPlateOpen(false);
  }, []);

  return (
    // The insets are runtime values no class can name, so they go through variables, as the field's lift does.
    <View
      className="flex-1 bg-background pb-[var(--inset-bottom)] pt-[var(--inset-top)]"
      style={vars({ "--inset-top": insets.top, "--inset-bottom": insets.bottom })}
    >
      <SheetHeader
        leading={{ icon: "X", label: "Close", onPress: onClose }}
        title={
          isIngredient ? ADD_INGREDIENT.title : logging === undefined ? title : LOG_SEARCH.title
        }
        // Logging has no create control in the header, as its boards draw none. An empty search still offers one.
        // Nor has an ingredient search, because the form would take the person away from the recipe.
        trailing={
          props.ingredient !== undefined || logging !== undefined
            ? undefined
            : { icon: "Plus", label: "Create a food", onPress: props.onCreateFood }
        }
        // The plate chip is wider than a control, so both ends are as wide as it and the title stays in the middle.
        hasWideSlots={logging !== undefined}
        trailingSlot={logging === undefined ? undefined : <PlateSheetChip onPress={openPlate} />}
      />
      {logging === undefined ? null : <LogPlateStrip day={logging.context.day} />}
      {props.ingredient !== undefined ? (
        <ScrollingResults query={query}>
          {(visibleRowCount, onMoreRowsChange) => (
            <IngredientSearchResults
              query={query}
              visibleRowCount={visibleRowCount}
              onMoreRowsChange={onMoreRowsChange}
              onOpenFood={onOpenFood}
              onOpenRecent={props.ingredient.onOpenRecent}
            />
          )}
        </ScrollingResults>
      ) : scope === "own" ? (
        // The list scrolls itself, so it can load the next page when the end is reached.
        <OwnFoodResults query={query} onCreateFood={props.onCreateFood} onOpenFood={onOpenFood} />
      ) : (
        <ScrollingResults query={query}>
          {(visibleRowCount, onMoreRowsChange) =>
            logging === undefined ? (
              <SearchResults
                query={query}
                visibleRowCount={visibleRowCount}
                onMoreRowsChange={onMoreRowsChange}
                onCreateFood={props.onCreateFood}
                onOpenFood={onOpenFood}
              />
            ) : (
              <LogSearchResults
                logging={logging}
                query={query}
                visibleRowCount={visibleRowCount}
                onMoreRowsChange={onMoreRowsChange}
                onCreateFood={props.onCreateFood}
                onOpenFood={onOpenFood}
                onPlateAdded={clearQuery}
              />
            )
          }
        </ScrollingResults>
      )}
      <SearchField
        autoFocus={autoFocus}
        dockAction={
          logging === undefined ? undefined : <LogPlateButton context={logging.context} />
        }
        label="Search foods"
        placeholder={SEARCH_LAUNCHER.label}
        ref={searchFieldRef}
        trailing={
          isPhotoOffered ? (
            <View className="flex-row items-center gap-2">
              <IconButton
                icon="Camera"
                label={PHOTO_CAMERA_BUTTON_NAME}
                size="sm"
                variant="ghost"
                onPress={photoEntry.openCamera}
              />
              <IconButton
                icon="ScanBarcode"
                label={SEARCH_LAUNCHER.scanLabel}
                size="sm"
                variant="ghost"
                onPress={onScanBarcode}
              />
            </View>
          ) : (
            <IconButton
              icon="ScanBarcode"
              label={SEARCH_LAUNCHER.scanLabel}
              size="sm"
              variant="ghost"
              onPress={onScanBarcode}
            />
          )
        }
        value={query}
        onChangeText={setQuery}
      />
      {logging === undefined ? null : (
        <>
          <PlateOpensAfterPhoto onOpen={openPlate} />
          <PlateSheet
            context={logging.context}
            open={isPlateOpen}
            onClose={closePlate}
            onSearch={setQuery}
          />
          {isPhotoOffered ? (
            <PhotoFirstUse
              open={photoEntry.isNoticeOpen}
              onClose={photoEntry.closeNotice}
              onContinue={photoEntry.continueToCamera}
            />
          ) : null}
        </>
      )}
    </View>
  );
}
