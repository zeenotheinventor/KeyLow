import { setTimeout as sleep } from "node:timers/promises";

import { bytesToBase64 } from "@keylow/core";
import { customFoodInputSchema } from "@keylow/core/schemas";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { createFood } from "../../../../api-client/src/repos/foods";
import {
  PNG_HEADER,
  buildJpeg,
  frameSegment,
  segment,
} from "../../../../core/test/photoLog/jpegFixtures";
import { anthropicMock } from "../support/anthropicMock";
import { callAssistant, newAssistantUser } from "../support/assistantClient";
import { requireServedFunction } from "../support/functionsLane";
import { adminClient } from "../support/stack";
import { deleteCreatedTestUsers } from "../support/users";

import type { ScriptedReply } from "../support/anthropicMock";
import type { TestUser } from "../support/users";

/*
 * `GET features` and `POST photo` of the served `assistant` function (KEY-1165, ADR 0006 Amendment 9), with only
 * the Messages API mocked. No real model is called and no photo is committed: the image is a tiny JPEG built here.
 * Each test finds its mocked replies by a marker that is inside the image's base64, and inside the names of the
 * foods it inserts, so its image call is the first request of the marker and its food pick the second.
 * The suite assumes the run does not cross UTC midnight, because the daily turns come back then.
 */

const OPUS = "claude-opus-5-5";
const HAIKU = "claude-haiku-5-5";
const dailyTurns = 15;

// Letters and digits whose bytes cannot spell a JPEG marker, sixteen of them so they fill whole base64 groups.
const alphabet = "abcde01234567";
const newMarker = () =>
  Array.from({ length: 16 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");

// A JPEG whose base64 holds the marker: the marker rides in a table segment, which stripping keeps.
function photoHolding(marker: string, size: { width?: number; height?: number } = {}): string {
  const markerBytes = Array.from(atob(marker), (letter) => letter.charCodeAt(0));
  for (let padding = 0; padding < 3; padding += 1) {
    const bytes = buildJpeg({
      frame: frameSegment(size.width ?? 640, size.height ?? 480),
      extras: [segment(0xdb, [0, ...Array.from({ length: padding }, () => 0x11), ...markerBytes])],
    });
    const base64 = bytesToBase64(bytes);
    if (base64.includes(marker)) {
      return base64;
    }
  }
  throw new Error("The marker did not line up");
}

const reply = (text: string, extra: Partial<ScriptedReply> = {}): ScriptedReply => ({
  blocks: [{ type: "text", text }],
  stopReason: "end_turn",
  ...extra,
});
const answer = (image: "food" | "no_food" | "unclear", items: { name: string; grams: number }[]) =>
  reply(JSON.stringify({ image, items }));
const picks = (...positions: (number | null)[]) =>
  reply(JSON.stringify({ picks: positions.map((position, line) => ({ line, position })) }));

type PhotoAnswer = { status: number; body: unknown };

async function postPhoto(user: TestUser, image: string): Promise<PhotoAnswer> {
  const response = await callAssistant("photo", { user, body: { image } });
  return { status: response.status, body: JSON.parse(response.text) };
}

// The ways undici ends a request whose server answered and closed before the upload was done.
function endedByEarlyClose(caught: unknown): boolean {
  if (!(caught instanceof TypeError)) {
    return false;
  }
  if (caught.message !== "terminated" && caught.message !== "fetch failed") {
    return false;
  }
  const code = caught.cause instanceof Error && "code" in caught.cause ? caught.cause.code : null;
  return code === "UND_ERR_SOCKET" || code === "ECONNRESET" || code === "EPIPE";
}

const hugePhotoAttempts = 3;

/**
 * The answer to a body over the request limit, or null when every attempt was closed early. The server refuses
 * such a body from its length without reading it, so it can answer and close while the client is still
 * uploading, and then the client sees a closed socket and no answer. Any other failure is thrown.
 */
async function postHugePhoto(user: TestUser): Promise<PhotoAnswer | null> {
  for (let attempt = 0; attempt < hugePhotoAttempts; attempt += 1) {
    try {
      return await postPhoto(user, "A".repeat(2_100_000));
    } catch (caught) {
      if (!endedByEarlyClose(caught)) {
        throw caught;
      }
    }
  }
  return null;
}

// One hit against a bucket whose limit is 1 is allowed only when the bucket was empty.
async function bucketWasEmpty(user: TestUser): Promise<boolean> {
  const { data, error } = await adminClient()
    .rpc("consume_rate_limit", {
      p_bucket: `assistant:turns:${user.id}`,
      p_max: 1,
      p_window_seconds: 86_400,
    })
    .single();
  if (error) {
    throw new Error("Could not probe the bucket", { cause: error });
  }
  return data.allowed;
}

const turnBucketOf = (user: TestUser) => `assistant:turns:${user.id}`;
const refundBucketOf = (user: TestUser) => `assistant:refunds:${user.id}`;

// The hits the bucket holds in today's window. The table is closed to every API role, so this counts them by
// probing: each probe adds one hit, and the first probe the bucket refuses says how many it held. It adds hits to
// the bucket, so it is the last thing a test does to it.
const probeLimit = 20;
async function hitsOf(bucket: string): Promise<number> {
  for (let probe = 0; probe <= probeLimit; probe += 1) {
    const { data, error } = await adminClient()
      .rpc("consume_rate_limit", {
        p_bucket: bucket,
        p_max: probeLimit,
        p_window_seconds: 86_400,
      })
      .single();
    if (error) {
      throw new Error("Could not probe the bucket", { cause: error });
    }
    if (!data.allowed) {
      return probeLimit - probe;
    }
  }
  throw new Error("The probe never found the edge of the bucket");
}

async function takeHits(bucket: string, hits: number): Promise<void> {
  for (let hit = 0; hit < hits; hit += 1) {
    const { error } = await adminClient().rpc("consume_rate_limit", {
      p_bucket: bucket,
      p_max: dailyTurns,
      p_window_seconds: 86_400,
    });
    expect(error).toBeNull();
  }
}

// An answer of 13 items is over the limit of 12, so the read ends `failed`.
const failingReplies = (): ScriptedReply[] => [
  answer(
    "food",
    Array.from({ length: 13 }, (_unused, index) => ({ name: `Test food ${index}`, grams: 50 })),
  ),
];

async function insertFood(user: TestUser, name: string) {
  const { food } = await createFood(
    user.client,
    user.id,
    customFoodInputSchema.parse({
      name,
      basis: "per_100g",
      kcal: 130,
      protein_g: 2.7,
      fat_g: 0.3,
      carbs_g: 28,
      portions: [],
    }),
  );
  return food;
}

async function usageRowsOf(user: TestUser) {
  // The service role can only insert here, so the person reads their own rows.
  const { data, error } = await user.client
    .from("assistant_usage")
    .select("turn_id,route,transport,model")
    .eq("user_id", user.id);
  if (error) {
    throw new Error("Could not read the usage rows", { cause: error });
  }
  return data;
}

async function countRows(table: "assistant_turns" | "assistant_messages", user: TestUser) {
  const { count, error } = await adminClient()
    .from(table)
    .select("*", { count: "exact", head: true })
    .eq("user_id", user.id);
  if (error) {
    throw new Error(`Could not count ${table}`, { cause: error });
  }
  return count ?? 0;
}

const markers: string[] = [];
const scripted = async (replies: ScriptedReply[]) => {
  const marker = newMarker();
  markers.push(marker);
  await anthropicMock.script(marker, replies);
  return marker;
};

beforeAll(async () => {
  await requireServedFunction(inject("stack"), "assistant");
}, 60_000);

afterAll(async () => {
  await Promise.all(markers.map((marker) => anthropicMock.forget(marker)));
  await deleteCreatedTestUsers();
});

describe("GET features", () => {
  it("says photo logging is on, because .env.test switches it on", async () => {
    const user = await newAssistantUser("assistant-photo");

    const response = await callAssistant("features", { method: "GET", user });

    expect(response.status).toBe(200);
    expect(JSON.parse(response.text)).toEqual({ photo: true });
  });

  it("needs a sign-in", async () => {
    const response = await callAssistant("features", { method: "GET" });

    expect(response.status).toBe(401);
  });
});

describe("a photo that is refused before it costs anything", () => {
  it("is not_a_photo for a PNG and too_large for a 2000 x 1500 JPEG, and uses no turn", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = await scripted([answer("no_food", [])]);

    const png = await postPhoto(user, bytesToBase64(PNG_HEADER));
    const wide = await postPhoto(user, photoHolding(marker, { width: 2000, height: 1500 }));

    expect([png, wide]).toEqual([
      { status: 200, body: { kind: "not_a_photo" } },
      { status: 200, body: { kind: "too_large" } },
    ]);
    expect(await anthropicMock.requests(marker)).toEqual([]);
    expect(await bucketWasEmpty(user)).toBe(true);
  });

  // The server does not read a body that says it is over the limit, so which side wins the race to close the
  // connection is not ours to fix. The test holds whichever way it ends, and the server's side is checked either way.
  it("is too_large for a huge body when the answer arrives, and writes no usage row and uses no turn either way", async () => {
    const user = await newAssistantUser("assistant-photo");

    const answered = await postHugePhoto(user);

    if (answered !== null) {
      expect(answered).toEqual({ status: 200, body: { kind: "too_large" } });
    }
    const photoRows = (await usageRowsOf(user)).filter((row) => row.route === "photo_read");
    expect(photoRows).toEqual([]);
    expect(await bucketWasEmpty(user)).toBe(true);
  });

  it("is an invalid request when the body is not a photo request", async () => {
    const user = await newAssistantUser("assistant-photo");

    const response = await callAssistant("photo", { user, body: { image: "QUJD", extra: true } });

    expect(response.status).toBe(400);
    expect(JSON.parse(response.text)).toMatchObject({ error: { code: "invalid_request" } });
  });
});

describe("the gates", () => {
  it("answers consent_needed to a person who has not consented, and the model is not reached", async () => {
    const user = await newAssistantUser("assistant-photo", { consented: false });
    const marker = await scripted([answer("no_food", [])]);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result).toEqual({
      status: 200,
      body: { kind: "notice", notice: { code: "consent_needed" } },
    });
    expect(await anthropicMock.requests(marker)).toEqual([]);
  });

  it("answers day_limit to a person who has used the day, and the model is not reached", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = await scripted([answer("no_food", [])]);
    for (let turn = 0; turn < dailyTurns; turn += 1) {
      const { error } = await adminClient().rpc("consume_rate_limit", {
        p_bucket: `assistant:turns:${user.id}`,
        p_max: dailyTurns,
        p_window_seconds: 86_400,
      });
      expect(error).toBeNull();
    }

    const result = await postPhoto(user, photoHolding(marker));

    expect(result.body).toMatchObject({ kind: "notice", notice: { code: "day_limit" } });
    expect(await anthropicMock.requests(marker)).toEqual([]);
  });
});

describe("a photo that is read", () => {
  it("returns two matched items with the food ids and the proposed amounts, and records two usage rows", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = newMarker();
    markers.push(marker);
    const rice = await insertFood(user, `Test rice ${marker} boiled`);
    const beans = await insertFood(user, `Test beans ${marker} tinned`);
    await anthropicMock.script(marker, [
      answer("food", [
        { name: rice.name, grams: 180 },
        { name: beans.name, grams: 90 },
      ]),
      picks(0, 0),
    ]);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      kind: "foods",
      items: [
        { status: "matched", words: rice.name, grams: 180, food: { id: rice.id } },
        { status: "matched", words: beans.name, grams: 90, food: { id: beans.id } },
      ],
    });
    const requests = await anthropicMock.requests(marker);
    expect(requests.map((request) => request["model"])).toEqual([OPUS, HAIKU]);

    const rows = await usageRowsOf(user);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.turn_id)).size).toBe(1);
    expect(rows.map((row) => [row.route, row.transport, row.model]).sort()).toEqual([
      ["photo_read", "none", HAIKU],
      ["photo_read", "none", OPUS],
    ]);
    // A photo is not a conversation: no turn and no message row.
    expect(await countRows("assistant_turns", user)).toBe(0);
    expect(await countRows("assistant_messages", user)).toBe(0);
    const { count } = await adminClient()
      .from("assistant_actions")
      .select("*", { count: "exact", head: true })
      .eq("user_id", user.id);
    expect(count).toBe(0);
  });

  it("returns an item whose words match nothing as not_found beside the matched one", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = newMarker();
    markers.push(marker);
    const rice = await insertFood(user, `Test rice ${marker} boiled`);
    await anthropicMock.script(marker, [
      answer("food", [
        { name: rice.name, grams: 150 },
        { name: `zzqx ${marker} unknown`, grams: 40 },
      ]),
      picks(0),
    ]);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result.body).toMatchObject({
      kind: "foods",
      items: [
        { status: "matched", food: { id: rice.id } },
        { status: "not_found", grams: 40 },
      ],
    });
  });

  it("returns every item not_found, and still kind foods, when the pick fails", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = newMarker();
    markers.push(marker);
    const rice = await insertFood(user, `Test rice ${marker} boiled`);
    await anthropicMock.script(marker, [
      answer("food", [{ name: rice.name, grams: 150 }]),
      reply("not the shape of a pick"),
    ]);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result.body).toMatchObject({ kind: "foods", items: [{ status: "not_found" }] });
  });

  it.each([
    ["no_food", [answer("no_food", [])], { kind: "no_food" }],
    ["unclear", [answer("unclear", [])], { kind: "unclear" }],
    [
      "a refusal",
      [{ blocks: [], stopReason: "refusal" } satisfies ScriptedReply],
      { kind: "refused" },
    ],
  ])("answers %s with its own kind", async (_name, replies, expected) => {
    const user = await newAssistantUser("assistant-photo");
    const marker = await scripted(replies);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result).toEqual({ status: 200, body: expected });
    // The turn is kept, and the refund bound is not touched.
    expect(await hitsOf(turnBucketOf(user))).toBe(1);
    expect(await hitsOf(refundBucketOf(user))).toBe(0);
  });

  it("answers timed_out when the model answers after the call's timeout", async () => {
    const user = await newAssistantUser("assistant-photo");
    const marker = await scripted([{ ...answer("no_food", []), delayMilliseconds: 33_000 }]);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result).toEqual({ status: 200, body: { kind: "timed_out" } });
    // The server's side failed, so the turn came back.
    expect(await hitsOf(turnBucketOf(user))).toBe(0);
  }, 70_000);
});

describe("a read that failed gives its turn back (ADR 0006, Amendment 10)", () => {
  it("leaves the person's hits for the day where they were before the request, and spends one refund", async () => {
    const user = await newAssistantUser("key1196-refund");
    const marker = await scripted(failingReplies());
    await takeHits(turnBucketOf(user), 3);

    const result = await postPhoto(user, photoHolding(marker));

    expect(result).toEqual({ status: 200, body: { kind: "failed" } });
    expect(await hitsOf(turnBucketOf(user))).toBe(3);
    expect(await hitsOf(refundBucketOf(user))).toBe(1);
  });

  it("still writes the usage rows of the failed read", async () => {
    const user = await newAssistantUser("key1196-refund");
    const marker = await scripted(failingReplies());

    await postPhoto(user, photoHolding(marker));

    const rows = (await usageRowsOf(user)).filter((row) => row.route === "photo_read");
    expect(rows).toHaveLength(1);
  });

  it("keeps the turn of the sixth failed read in a day, because the bound of 5 is used up", async () => {
    const user = await newAssistantUser("key1196-refund");
    for (let read = 0; read < 6; read += 1) {
      const marker = await scripted(failingReplies());

      const result = await postPhoto(user, photoHolding(marker));

      expect(result).toEqual({ status: 200, body: { kind: "failed" } });
    }

    // Six turns taken, five given back. The sixth bound hit was refused and stays counted.
    expect(await hitsOf(turnBucketOf(user))).toBe(1);
    expect(await hitsOf(refundBucketOf(user))).toBe(6);
  }, 60_000);
});

describe("a read the phone cancels is stopped, and its turn is kept (ADR 0006, Amendment 11)", () => {
  // The image answer comes this long after the request reaches the mock, inside the call's own 30 s timeout.
  const lateMilliseconds = 6_000;
  // Past the late answer, so a read that was not stopped has gone on to its food pick by then.
  const settleMilliseconds = lateMilliseconds + 4_000;

  // Sends the photo and gives back the promise of its answer, which the abort ends with an error.
  function sendPhoto(user: TestUser, image: string, signal: AbortSignal): Promise<Response> {
    const { apiUrl, anonKey } = inject("stack");
    return fetch(`${apiUrl}/functions/v1/assistant/photo`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.accessToken}`,
      },
      body: JSON.stringify({ image }),
      signal,
    });
  }

  async function untilTheMockHasRequests(marker: string, count: number): Promise<void> {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      if ((await anthropicMock.requests(marker)).length >= count) {
        return;
      }
      await sleep(200);
    }
    throw new Error(`The mock did not receive ${count} request(s) for the marker in time`);
  }

  // This is also the check of the finding the ticket asks for: that a client that went away while the function
  // was still working does not leave the read running. If the runtime neither reports the disconnect nor ends the
  // worker, the read runs on, the food pick reaches the mock and the first assertion fails with that said.
  it("makes no food pick call and no pick usage row, keeps the turn and spends no refund", async () => {
    const user = await newAssistantUser("key1198-stop");
    const marker = newMarker();
    markers.push(marker);
    const rice = await insertFood(user, `Test rice ${marker} boiled`);
    await anthropicMock.script(marker, [
      { ...answer("food", [{ name: rice.name, grams: 150 }]), delayMilliseconds: lateMilliseconds },
      picks(0),
    ]);
    const phone = new AbortController();
    const sent = sendPhoto(user, photoHolding(marker), phone.signal).catch(
      (caught: unknown) => caught,
    );

    await untilTheMockHasRequests(marker, 1);
    phone.abort();
    await sent;
    await sleep(settleMilliseconds);

    const requests = await anthropicMock.requests(marker);
    expect(
      requests.map((request) => request["model"]),
      "the food pick reached the mock, so the read ran on after the client went away",
    ).toEqual([OPUS]);
    // The image call's own row may or may not exist, depending on how the stop came, so only the pick's is checked.
    const photoRows = (await usageRowsOf(user)).filter((row) => row.route === "photo_read");
    expect(photoRows.filter((row) => row.model === HAIKU)).toEqual([]);
    expect(await hitsOf(turnBucketOf(user))).toBe(1);
    expect(await hitsOf(refundBucketOf(user))).toBe(0);
  }, 60_000);
});
