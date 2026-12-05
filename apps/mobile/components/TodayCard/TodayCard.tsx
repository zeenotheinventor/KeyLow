import { TRAIN_HOME, TRAIN_PICK_DAY, describeTodayCard } from "@keylow/core/copy";
import { View } from "react-native";

import { Badge, Button, Card, Text } from "../ui";
import { SetsProgressBar } from "./SetsProgressBar";

import type { TodayCardProps } from "./types";

/**
 * The Train home's Today card in its four states, as the `train · today`, `train · in-progress` and
 * `train · rest-day` boards draw them: the planned day with Start, the session in progress with its sets and
 * Resume, the finished session with View session, and the rest day with the next day and the muscles still
 * recovering. Every word is core's (`describeTodayCard`). A button is drawn only when its handler is given,
 * so none is a dead control. Start, Resume, Pick day, Log another session and Log a session are dimmed when
 * `isStartAndResumeDisabled`, and View session is not, since it reads what is saved. Log another session
 * (Done) and Log a session (rest day) are drawn on no board (KEY-492): they are secondary buttons like the
 * no routine card's, under the card's copy. Pick day is drawn on no board either: it is a secondary button
 * under Start, Log another session and Log a session, and not on the card of a session in progress. The
 * planned and rest cards carry one caption line when today's session made up an earlier day (KEY-531, drawn
 * on no board): it sits under the load line, or under the rest day's body.
 */
export function TodayCard({
  card,
  context,
  isStartAndResumeDisabled,
  isStarting = false,
  onStart,
  onResume,
  onViewSession,
  onLogAnother,
  onLogSession,
  onPickDay,
}: TodayCardProps) {
  const copy = describeTodayCard(card, context);
  const madeUpLine =
    (copy.kind === "planned" || copy.kind === "rest") && copy.madeUpLine !== undefined ? (
      <Text tone="secondary" variant="caption">
        {copy.madeUpLine}
      </Text>
    ) : null;
  const pickDay =
    onPickDay === undefined ? null : (
      <Button
        className="mt-2"
        disabled={isStartAndResumeDisabled}
        fullWidth
        loading={isStarting}
        variant="secondary"
        onPress={onPickDay}
      >
        {TRAIN_PICK_DAY.action}
      </Button>
    );

  return (
    <Card aria-label={TRAIN_HOME.todaySectionName} role="region">
      <View className="gap-1">
        <Text tone="muted" variant="caption">
          {copy.heading}
        </Text>
        {copy.kind === "planned" ? (
          <>
            {/* The routine line is as wide as the row at the default text size ("Full body" beside "Push pull legs
                and full body · day 7 of 7" is 319 of 326 points), so at a larger size the row wraps and the
                line goes under the name, and a line wider than the row wraps in itself. Nothing clips. */}
            <View className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <Text className="min-w-0 shrink" role="heading" variant="h2">
                {copy.title}
              </Text>
              <Text className="min-w-0 shrink" tone="secondary" variant="caption">
                {copy.dayLine}
              </Text>
            </View>
            <Text tone="secondary" variant="caption">
              {copy.loadLine}
            </Text>
            {madeUpLine}
            {onStart === undefined ? null : (
              <Button
                className="mt-3"
                disabled={isStartAndResumeDisabled}
                fullWidth
                icon="Play"
                loading={isStarting}
                onPress={onStart}
              >
                {copy.action}
              </Button>
            )}
            {pickDay}
          </>
        ) : null}
        {copy.kind === "in_progress" ? (
          <>
            <View className="flex-row items-baseline justify-between gap-3">
              <Text className="min-w-0 shrink" role="heading" variant="h2">
                {copy.title}
              </Text>
              <Badge dot tone="accent">
                {copy.statusLabel}
              </Badge>
            </View>
            <Text tone="secondary" variant="caption">
              {copy.summaryLine}
            </Text>
            {card.kind === "in_progress" && card.setsPlanned > 0 ? (
              <SetsProgressBar setsLogged={card.setsLogged} setsPlanned={card.setsPlanned} />
            ) : null}
            {onResume === undefined ? null : (
              <Button
                className="mt-3"
                disabled={isStartAndResumeDisabled}
                fullWidth
                icon="Play"
                onPress={onResume}
              >
                {copy.action}
              </Button>
            )}
          </>
        ) : null}
        {copy.kind === "done" ? (
          <>
            <View className="flex-row items-baseline justify-between gap-3">
              <Text className="min-w-0 shrink" role="heading" variant="h2">
                {copy.title}
              </Text>
              <Badge dot tone="success">
                {copy.statusLabel}
              </Badge>
            </View>
            <Text tone="secondary" variant="caption">
              {copy.summaryLine}
            </Text>
            {onViewSession === undefined ? null : (
              <Button
                className="-ml-2 mb-1 mt-2 self-start"
                size="sm"
                tone="accent-ink"
                variant="ghost"
                onPress={onViewSession}
              >
                {copy.action}
              </Button>
            )}
            {onLogAnother === undefined ? null : (
              <Button
                className="mt-3"
                disabled={isStartAndResumeDisabled}
                fullWidth
                loading={isStarting}
                variant="secondary"
                onPress={onLogAnother}
              >
                {copy.logAnotherAction}
              </Button>
            )}
            {pickDay}
          </>
        ) : null}
        {copy.kind === "rest" ? (
          <>
            <Text role="heading" variant="h2">
              {copy.title}
            </Text>
            {copy.body === null ? null : <Text tone="secondary">{copy.body}</Text>}
            {madeUpLine}
            {onLogSession === undefined ? null : (
              <Button
                className="mt-3"
                disabled={isStartAndResumeDisabled}
                fullWidth
                loading={isStarting}
                variant="secondary"
                onPress={onLogSession}
              >
                {copy.logSessionAction}
              </Button>
            )}
            {pickDay}
          </>
        ) : null}
      </View>
    </Card>
  );
}
