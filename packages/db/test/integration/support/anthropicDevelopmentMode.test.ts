import { PHOTO_ROUTE_DEADLINE_MS, photoModelAnswerSchema } from "@keylow/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { devPhotoReplyOf } from "./anthropicDevelopmentMode";
import { createAnthropicMockClient } from "./anthropicMock";
import { startOffMock } from "./offMockServer";

import type { OffMockServer } from "./offMockServer";

// The development mode of the Messages API mock (KEY-1183): a photo request that matches no registered marker is
// answered with a canned plate, so a development build can fill the plate with no model call. The suite never
// turns the mode on, and the first tests show that nothing changes without it.

let developmentServer: OffMockServer | undefined;
let plainServer: OffMockServer | undefined;
let developmentUrl: string;
let plainUrl: string;

beforeAll(async () => {
  developmentServer = await startOffMock(0, { developmentMode: true });
  plainServer = await startOffMock(0);
  developmentUrl = `http://127.0.0.1:${developmentServer.port}`;
  plainUrl = `http://127.0.0.1:${plainServer.port}`;
});

afterAll(async () => {
  await developmentServer?.close();
  await plainServer?.close();
});

// Not a picture: the mock never decodes the data, it only keeps its length.
const imageData = "A".repeat(1234);

const imageRequest = (extra: string = "") => ({
  model: "claude-haiku-5-5",
  max_tokens: 1024,
  messages: [
    {
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageData } },
        { type: "text", text: `Read the foods on this plate.${extra}` },
      ],
    },
  ],
});

type Candidate = { position: number; name: string };

const pickRequest = (lines: { text: string; candidates: Candidate[] }[]) => ({
  model: "claude-haiku-5-5",
  max_tokens: 1024,
  messages: [
    {
      role: "user",
      content: `<untrusted_data source="recipe_food_choices">${JSON.stringify({
        lines: lines.map((line, number) => ({ line: number, food_word: line.text, ...line })),
      })}</untrusted_data>`,
    },
  ],
});

async function postMessages(baseUrl: string, body: unknown) {
  const response = await fetch(`${baseUrl}/anthropic/v1/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": "test" },
    body: JSON.stringify(body),
  });
  const answer: unknown = await response.json();
  return { status: response.status, body: answer };
}

const isList = (value: unknown): value is unknown[] => Array.isArray(value);

function textOf(message: unknown): string {
  if (typeof message !== "object" || message === null || !("content" in message)) {
    throw new Error("The answer is not a message");
  }
  const blocks: unknown = message.content;
  const [block] = isList(blocks) ? blocks : [];
  if (typeof block !== "object" || block === null || !("text" in block)) {
    throw new Error("The answer has no text block");
  }
  return String(block.text);
}

const switchAnswer = (baseUrl: string, answer: unknown) =>
  fetch(`${baseUrl}/__mock/anthropic/dev-photo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ answer }),
  });

async function plateOf(baseUrl: string) {
  const answer = await postMessages(baseUrl, imageRequest());
  return photoModelAnswerSchema.parse(JSON.parse(textOf(answer.body)));
}

describe("without development mode", () => {
  it("answers an image request that matches no marker with the short text reply", async () => {
    const answer = await postMessages(plainUrl, imageRequest());

    expect(answer.status).toBe(200);
    expect(textOf(answer.body)).toBe("Noted.");
  });

  it("has no dev-photo switch", async () => {
    const response = await switchAnswer(plainUrl, "no_food");

    expect(response.status).toBe(404);
  });

  it("keeps an image request of a registered marker as it came", async () => {
    const client = createAnthropicMockClient(plainUrl);
    const marker = `marker-${crypto.randomUUID()}`;
    await client.script(marker, [
      { blocks: [{ type: "text", text: "Seen." }], stopReason: "end_turn" },
    ]);

    await postMessages(plainUrl, imageRequest(marker));

    expect(JSON.stringify(await client.requests(marker))).toContain(imageData);
  });
});

describe("in development mode", () => {
  it("answers an image request with the canned plate of four foods", async () => {
    expect(await plateOf(developmentUrl)).toEqual({
      image: "food",
      items: [
        { name: "chicken breast, grilled", grams: 150 },
        { name: "basmati rice, boiled", grams: 180 },
        { name: "broccoli, boiled", grams: 80 },
        { name: "green sauce", grams: 30 },
      ],
    });
  });

  it("answers the pick request with the first candidate of each line that has one", async () => {
    const answer = await postMessages(
      developmentUrl,
      pickRequest([
        {
          text: "chicken",
          candidates: [
            { position: 0, name: "Chicken, breast" },
            { position: 1, name: "Chicken, thigh" },
          ],
        },
        { text: "rice", candidates: [{ position: 0, name: "Rice, white" }] },
        { text: "sauce", candidates: [] },
      ]),
    );

    expect(JSON.parse(textOf(answer.body))).toEqual({
      picks: [
        { line: 0, position: 0 },
        { line: 1, position: 0 },
        { line: 2, position: null },
      ],
    });
  });

  it("answers null for the canned plate's own not found line, whatever candidates it is offered", async () => {
    const answer = await postMessages(
      developmentUrl,
      pickRequest([
        {
          text: "broccoli, boiled",
          candidates: [{ position: 0, name: "Broccoli, green, boiled" }],
        },
        {
          text: "green sauce",
          candidates: [
            { position: 0, name: "Sauce, duck a l'orange" },
            { position: 1, name: "Sauce, tomato" },
          ],
        },
      ]),
    );

    expect(JSON.parse(textOf(answer.body))).toEqual({
      picks: [
        { line: 0, position: 0 },
        { line: 1, position: null },
      ],
    });
  });

  it("answers the first candidate for a line of other words that sounds like it", async () => {
    const answer = await postMessages(
      developmentUrl,
      pickRequest([
        { text: "green sauce with herbs", candidates: [{ position: 0, name: "Sauce, herb" }] },
      ]),
    );

    expect(JSON.parse(textOf(answer.body))).toEqual({ picks: [{ line: 0, position: 0 }] });
  });

  it("answers a request that is neither a photo nor a pick with the short text reply", async () => {
    const answer = await postMessages(developmentUrl, {
      model: "claude-haiku-5-5",
      max_tokens: 1024,
      messages: [{ role: "user", content: [{ type: "text", text: "Hello" }] }],
    });

    expect(textOf(answer.body)).toBe("Noted.");
  });

  it("prefers the script of a registered marker to the canned plate", async () => {
    const client = createAnthropicMockClient(developmentUrl);
    const marker = `marker-${crypto.randomUUID()}`;
    await client.script(marker, [
      { blocks: [{ type: "text", text: "Scripted." }], stopReason: "end_turn" },
    ]);

    const answer = await postMessages(developmentUrl, imageRequest(marker));

    expect(textOf(answer.body)).toBe("Scripted.");
  });

  describe("the dev-photo switch", () => {
    it("answers three foods no catalogue holds for all_not_found", async () => {
      expect((await switchAnswer(developmentUrl, "all_not_found")).status).toBe(204);

      const plate = await plateOf(developmentUrl);

      expect(plate.image).toBe("food");
      expect(plate.items).toHaveLength(3);
      expect(plate.items.map((item) => item.name)).toEqual([
        "zzqx flonk",
        "zzqx brelm",
        "zzqx vandle",
      ]);
    });

    it("answers no food and no items for no_food", async () => {
      await switchAnswer(developmentUrl, "no_food");

      expect(await plateOf(developmentUrl)).toEqual({ image: "no_food", items: [] });
    });

    it("answers no items for unclear", async () => {
      await switchAnswer(developmentUrl, "unclear");

      expect(await plateOf(developmentUrl)).toEqual({ image: "unclear", items: [] });
    });

    it("answers a refusal for refused", async () => {
      await switchAnswer(developmentUrl, "refused");

      const answer = await postMessages(developmentUrl, imageRequest());

      expect(answer.body).toMatchObject({ stop_reason: "refusal", content: [] });
    });

    it("holds the answer back for slow, longer than the route's deadline", async () => {
      await switchAnswer(developmentUrl, "slow");
      const controller = new AbortController();
      const waiting = fetch(`${developmentUrl}/anthropic/v1/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": "test" },
        body: JSON.stringify(imageRequest()),
        signal: controller.signal,
      }).then(() => "answered");
      const outcome = await Promise.race([
        waiting,
        new Promise((resolve) => {
          setTimeout(() => {
            resolve("still waiting");
          }, 300);
        }),
      ]);
      controller.abort();
      await waiting.catch(() => undefined);

      expect(outcome).toBe("still waiting");
      expect(devPhotoReplyOf("slow").delayMilliseconds).toBeGreaterThan(PHOTO_ROUTE_DEADLINE_MS);
    });

    it("keeps the answer until the next switch, and goes back to the plate for foods", async () => {
      await switchAnswer(developmentUrl, "no_food");
      expect((await plateOf(developmentUrl)).image).toBe("no_food");
      expect((await plateOf(developmentUrl)).image).toBe("no_food");

      await switchAnswer(developmentUrl, "foods");

      expect((await plateOf(developmentUrl)).items).toHaveLength(4);
    });

    it("refuses an answer it does not know and keeps the one it had", async () => {
      await switchAnswer(developmentUrl, "no_food");

      const response = await switchAnswer(developmentUrl, "a fish supper");

      expect(response.status).toBe(400);
      expect((await plateOf(developmentUrl)).image).toBe("no_food");
      await switchAnswer(developmentUrl, "foods");
    });
  });

  describe("the requests it keeps", () => {
    it("shows the image of a request as its length", async () => {
      const client = createAnthropicMockClient(developmentUrl);
      await postMessages(developmentUrl, imageRequest());

      const kept = await client.requests("");

      const last = kept.at(-1);
      expect(JSON.stringify(last)).not.toContain(imageData);
      expect(last).toMatchObject({
        messages: [
          {
            content: [
              { type: "image", source: { type: "base64", media_type: "image/jpeg", data: 1234 } },
              { type: "text" },
            ],
          },
        ],
      });
    });

    it("shows the image of a registered marker's request as its length too", async () => {
      const client = createAnthropicMockClient(developmentUrl);
      const marker = `marker-${crypto.randomUUID()}`;
      await client.script(marker, [
        { blocks: [{ type: "text", text: "Seen." }], stopReason: "end_turn" },
      ]);

      await postMessages(developmentUrl, imageRequest(marker));

      const kept = JSON.stringify(await client.requests(marker));
      expect(kept).not.toContain(imageData);
      expect(kept).toContain('"data":1234');
    });
  });
});
