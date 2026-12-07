import {
  PHOTO_PLATE,
  PLATE,
  describeDismissNotFound,
  describeFoodCount,
  describeLogPlateAction,
  describeLogPlateActionName,
  describeSearchForNotFound,
  UNDO_LABEL,
} from "@keylow/core/copy";
import { isPhotoEstimate } from "@keylow/core/photoLog";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { useIsOnline } from "../../../../lib/connectivity";
import { withLogContext } from "../../../../lib/navigation";
import { useLogPlate, usePlate } from "../../../../lib/plate";
import { logRecipePath } from "../../../../lib/recipeRoutes";
import {
  Banner,
  Button,
  GroupedList,
  PlateNotFoundRow,
  SheetScrollView,
  Text,
  TimeRow,
  useToast,
} from "../../../ui";
import { PlateSheetRow } from "../PlateSheetRow";
import { PlateTotalsCard } from "../PlateTotalsCard";

import type { PlateSheetContentProps } from "./types";
import type { PlateItem } from "@keylow/core/plate";

/**
 * What Your plate holds while it is open: the heading with the count and Clear plate, the rows with their
 * amounts, the totals, the plate's one Time row and Log foods. The rows and the totals scroll, so a long plate
 * never pushes the Time row or Log foods off the screen. Clear plate acts at once, closes the sheet and says so
 * in a toast whose Undo puts the plate back, rows, amounts and time. While the plate is logged, Clear plate and
 * the Time row are dimmed and do nothing. When the plate cannot be logged, the sheet's error sentence shows
 * above them and the sheet stays open. It is mounted only while the sheet is, so the sentence is gone the next
 * time the sheet opens. A row's name opens the portion picker on that row, to change its unit. It is dimmed
 * while the connection is lost, because the picker reads the food's portions.
 *
 * After a photo, a line above the rows says the amounts are estimates while any row still is one, and the
 * foods the catalogue did not have follow the food rows as not found rows, which count for nothing and are
 * never logged. With no food on the plate the heading and those rows are all there is, as an empty plate has
 * no Clear plate, totals, Time row or Log button.
 */
export function PlateSheetContent({
  onClose,
  onSearch,
  context,
  time,
  isNow,
  isTimePickerOpen,
  onOpenTime,
}: PlateSheetContentProps) {
  const {
    items,
    count,
    notFound,
    canLog,
    isLogging,
    setQuantity,
    remove,
    dismissNotFound,
    clear,
    restore,
  } = usePlate();
  const { logPlate } = useLogPlate(context);
  const toast = useToast();
  const router = useRouter();
  const isOnline = useIsOnline();
  const [hasFailed, setHasFailed] = useState(false);

  function logTheFoods() {
    setHasFailed(false);
    void logPlate().then((result) => {
      if (!result.ok && result.wasIgnored !== true) {
        setHasFailed(true);
      }
    });
  }

  const hasFoods = count > 0;
  const isLastRow = count + notFound.length === 1;

  function removeFood(key: string) {
    remove(key);
    // An empty plate has nothing to show, so the sheet goes with its last row.
    if (isLastRow) {
      onClose();
    }
  }

  function dismissFoodNotFound(key: string) {
    dismissNotFound(key);
    if (isLastRow) {
      onClose();
    }
  }

  function searchForFoodNotFound(key: string, words: string) {
    dismissNotFound(key);
    onSearch(words);
    onClose();
  }

  function openRow(item: PlateItem) {
    const path =
      item.kind === "recipe" ? logRecipePath(item.recipe.id) : `/foods/${item.foodId}/log`;
    router.push(withLogContext(path, context, { plate: item.key }));
  }

  function clearThePlate() {
    clear();
    // An empty plate has nothing to show, so the sheet goes with it, and the toast is where Undo is.
    onClose();
    toast.show({ message: PLATE.cleared, icon: "X", actionLabel: UNDO_LABEL, onAction: restore });
  }

  return (
    <View className="flex-1 gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-baseline gap-2">
          <Text role="heading" variant="h2">
            {PLATE.title}
          </Text>
          <Text tone="muted" variant="caption">
            {describeFoodCount(count)}
          </Text>
        </View>
        {/* The label's end lines up with the sheet's edge, as the board draws it. */}
        {hasFoods ? (
          <Button
            className="-mr-2"
            disabled={isLogging}
            size="sm"
            tone="danger"
            variant="ghost"
            onPress={clearThePlate}
          >
            {PLATE.clear}
          </Button>
        ) : null}
      </View>
      {hasFailed ? <Banner sentence title={PLATE.notLogged} variant="error" /> : null}
      <SheetScrollView
        className="flex-1"
        contentContainerClassName="gap-3"
        keyboardShouldPersistTaps="handled"
      >
        {items.some(isPhotoEstimate) ? (
          <Text className="px-1" role="status" tone="secondary">
            {PHOTO_PLATE.estimatesLine}
          </Text>
        ) : null}
        <GroupedList hidesTitle label={PLATE.rowsLabel} title={PLATE.rowsLabel}>
          {items.map((item) => (
            <PlateSheetRow
              key={item.key}
              isDisabled={isLogging}
              isEstimate={isPhotoEstimate(item)}
              isOpenDisabled={!isOnline}
              item={item}
              onAmountChange={(text) => {
                setQuantity(item.key, text);
              }}
              onOpen={() => {
                openRow(item);
              }}
              onRemove={() => {
                removeFood(item.key);
              }}
            />
          ))}
          {notFound.map((entry) => (
            <PlateNotFoundRow
              key={entry.key}
              disabled={isLogging}
              dismissName={describeDismissNotFound(entry.words)}
              line={PHOTO_PLATE.notFoundLine}
              searchLabel={PHOTO_PLATE.searchForItAction}
              searchName={describeSearchForNotFound(entry.words)}
              words={entry.words}
              onDismiss={() => {
                dismissFoodNotFound(entry.key);
              }}
              onSearch={() => {
                searchForFoodNotFound(entry.key, entry.words);
              }}
            />
          ))}
        </GroupedList>
        {hasFoods ? <PlateTotalsCard day={context.day} /> : null}
      </SheetScrollView>
      {hasFoods ? (
        <>
          <TimeRow
            disabled={isLogging}
            isNow={isNow}
            open={isTimePickerOpen}
            time={time}
            onPress={onOpenTime}
          />
          <Button
            accessibilityLabel={describeLogPlateActionName(count)}
            disabled={!canLog && !isLogging}
            fullWidth
            loading={isLogging}
            size="lg"
            onPress={logTheFoods}
          >
            {describeLogPlateAction(count)}
          </Button>
        </>
      ) : null}
    </View>
  );
}
