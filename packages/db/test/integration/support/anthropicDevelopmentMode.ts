// The development mode of the Messages API mock (KEY-1183). `pnpm --filter @keylow/db mock:serve` turns it on, and
// the integration suite never does. A photo request that matches no registered marker is answered with a canned
// plate, and the food pick that follows is answered with the first candidate of each line, so a photo taken on a
// development build comes back as foods against the local stack with no model call. This file is the canned
// answers and how a request is read. The server that uses them is offMockServer.ts.
import { PHOTO_ROUTE_DEADLINE_MS } from "@keylow/core";

import type { ModelRequestBody, ScriptedReply } from "./anthropicMock";

/** What `POST /__mock/anthropic/dev-photo` can switch the canned photo answer to. */
export const devPhotoAnswers = [
  "foods",
  "all_not_found",
  "no_food",
  "unclear",
  "refused",
  "slow",
] as const;

export type DevPhotoAnswer = (typeof devPhotoAnswers)[number];

export const defaultDevPhotoAnswer: DevPhotoAnswer = "foods";

export function isDevPhotoAnswer(value: unknown): value is DevPhotoAnswer {
  return devPhotoAnswers.some((answer) => answer === value);
}

type PlateItem = { name: string; grams: number };

// The plate's one food that is shown not found: the board `plate · from-photo-not-found` reads "green sauce". The
// route's search on its last word, "sauce", would offer it a sauce, so the pick answers null for this line whatever
// it is offered.
const NOT_FOUND_WORDS = "green sauce";

// The canvas's sample plate. The first three are words the local catalogue's own foods match.
const samplePlate: PlateItem[] = [
  { name: "chicken breast, grilled", grams: 150 },
  { name: "basmati rice, boiled", grams: 180 },
  { name: "broccoli, boiled", grams: 80 },
  { name: NOT_FOUND_WORDS, grams: 30 },
];

// Words no catalogue holds, so the photo reads as food and every item is not found.
const unknownFoods: PlateItem[] = [
  { name: "zzqx flonk", grams: 120 },
  { name: "zzqx brelm", grams: 90 },
  { name: "zzqx vandle", grams: 40 },
];

// Past the deadline of the whole route, so the image call is cut off by its own bound and the route answers timed_out.
const SLOW_DELAY_MILLISECONDS = PHOTO_ROUTE_DEADLINE_MS + 5_000;

const textReply = (text: string): ScriptedReply => ({
  blocks: [{ type: "text", text }],
  stopReason: "end_turn",
});

const plateReply = (image: "food" | "no_food" | "unclear", items: PlateItem[]): ScriptedReply =>
  textReply(JSON.stringify({ image, items }));

/** The reply to a photo request for the answer that is switched on. */
export function devPhotoReplyOf(answer: DevPhotoAnswer): ScriptedReply {
  switch (answer) {
    case "foods":
      return plateReply("food", samplePlate);
    case "all_not_found":
      return plateReply("food", unknownFoods);
    case "no_food":
      return plateReply("no_food", []);
    case "unclear":
      return plateReply("unclear", []);
    case "refused":
      return { blocks: [], stopReason: "refusal" };
    case "slow":
      return { ...plateReply("food", samplePlate), delayMilliseconds: SLOW_DELAY_MILLISECONDS };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

const contentBlocksOf = (body: ModelRequestBody): unknown[] => {
  const messages = isList(body["messages"]) ? body["messages"] : [];
  // A message's content is a list of blocks, or one string.
  return messages.flatMap((message: unknown) => {
    const content = isRecord(message) ? message["content"] : undefined;
    return isList(content) ? content : [content];
  });
};

/** Whether a message of the request carries an image block. */
export function holdsImage(body: ModelRequestBody): boolean {
  return contentBlocksOf(body).some((block) => isRecord(block) && block["type"] === "image");
}

// A copy of the value in which the data of every image block is its length.
function withoutImageData(value: unknown): unknown {
  if (isList(value)) {
    return value.map(withoutImageData);
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => {
      if (value["type"] === "image" && key === "source" && isRecord(child)) {
        const data = child["data"];
        return [key, { ...child, ...(typeof data === "string" ? { data: data.length } : {}) }];
      }
      return [key, withoutImageData(child)];
    }),
  );
}

/** The request as the mock keeps it: an image's data is replaced by its length, so no photo sits in memory. */
export function keptRequestOf(body: ModelRequestBody): ModelRequestBody {
  const kept = withoutImageData(body);
  return isRecord(kept) ? kept : {};
}

const pickDataPattern = /<untrusted_data source="recipe_food_choices">([\s\S]*)<\/untrusted_data>/;

type PickLine = { text: unknown; candidateCount: number };

// The lines of a food pick request, or undefined when it is not a food pick request.
function pickLinesOf(body: ModelRequestBody): PickLine[] | undefined {
  for (const block of contentBlocksOf(body)) {
    const text = isRecord(block) ? block["text"] : block;
    const json = typeof text === "string" ? pickDataPattern.exec(text)?.[1] : undefined;
    if (json === undefined) {
      continue;
    }
    const data: unknown = JSON.parse(json);
    if (isRecord(data) && isList(data["lines"])) {
      return data["lines"].map((line: unknown) => ({
        text: isRecord(line) ? line["text"] : undefined,
        candidateCount:
          isRecord(line) && isList(line["candidates"]) ? line["candidates"].length : 0,
      }));
    }
  }
  return undefined;
}

/**
 * The reply to a food pick request: the first candidate of each line that has one, and none for the rest. The plate's
 * own not found line gets none, whatever it is offered.
 */
export function devPickReplyOf(body: ModelRequestBody): ScriptedReply | undefined {
  const lines = pickLinesOf(body);
  if (lines === undefined) {
    return undefined;
  }
  const picks = lines.map(({ text, candidateCount }, line) => ({
    line,
    position: candidateCount > 0 && text !== NOT_FOUND_WORDS ? 0 : null,
  }));
  return textReply(JSON.stringify({ picks }));
}
