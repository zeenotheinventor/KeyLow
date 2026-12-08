import { assert, assertEquals, assertFalse, assertStringIncludes } from "@std/assert";

import {
  PHOTO_MAX_BYTES,
  PHOTO_MAX_REQUEST_BYTES,
  PHOTO_PICK_TIMEOUT_MS,
  PHOTO_READ_TIMEOUT_MS,
  photoReadResultSchema,
} from "../core.ts";
import { PHOTO_READ_SYSTEM_PROMPT, PHOTO_READ_USER_TEXT } from "./photoPrompt.ts";
import { createPhotoReader, preparePhoto } from "./photoRead.ts";
import {
  PNG_BYTES,
  base64Of,
  exifBytes,
  jpegHoldingMarker,
  jpegOf,
  newMarker,
} from "./photoTesting.ts";
import { spyOnConsole } from "./testing.ts";

import type { Food, FoodPortion } from "../core.ts";
import type {
  GenerationFailure,
  GenerationOutcome,
  GenerationRequest,
  GenerationServices,
} from "./generate.ts";
import type { PhotoReaderDependencies } from "./photoRead.ts";
import type { FoodPickLine, FoodPickOutcome } from "./recipeParse.ts";

const userId = "00000000-0000-4000-8000-0000000000a1";
const turnId = "00000000-0000-4000-8000-0000000000d3";
const riceId = "00000000-0000-4000-8000-0000000000f1";
const beansId = "00000000-0000-4000-8000-0000000000f2";

const postOf = (body: BodyInit | null, headers: HeadersInit = {}) =>
  new Request("http://localhost/assistant/photo", { method: "POST", body, headers });
const postImage = (image: string) => postOf(JSON.stringify({ image }));
const postBytes = (bytes: Uint8Array) => postImage(base64Of(bytes));

// ---------------------------------------------------------------------------------------------------------
// preparePhoto: the request before any turn is used.

Deno.test("a JPEG is prepared as base64, and its metadata is stripped", async () => {
  const prepared = await preparePhoto(postBytes(jpegOf({ withExif: true })));

  assertEquals(prepared, { ok: true, image: base64Of(jpegOf()) });
});

Deno.test("a body over the request limit is too_large, found by length alone", async () => {
  const prepared = await preparePhoto(
    postOf("{}", { "content-length": String(PHOTO_MAX_REQUEST_BYTES + 1) }),
  );

  assertEquals(prepared, { ok: false, kind: "too_large" });
});

Deno.test(
  "a body that grows past the limit while it is read is too_large, and is not read to its end",
  async () => {
    let chunksRead = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksRead += 1;
        controller.enqueue(new Uint8Array(500_000).fill(97));
      },
    });

    const prepared = await preparePhoto(postOf(endless));

    assertEquals(prepared, { ok: false, kind: "too_large" });
    assert(chunksRead < 20, `read ${chunksRead} chunks`);
  },
);

Deno.test(
  "an over-size string is too_large before the schema can call it an invalid request",
  async () => {
    const prepared = await preparePhoto(postImage("A".repeat(PHOTO_MAX_REQUEST_BYTES)));

    assertEquals(prepared, { ok: false, kind: "too_large" });
  },
);

Deno.test(
  "a body that is not JSON, or has a key nobody agreed to, is an invalid request",
  async () => {
    assertEquals(await preparePhoto(postOf("not json")), { ok: false, kind: "invalid_request" });
    assertEquals(await preparePhoto(postOf(JSON.stringify({ image: "QUJD", extra: 1 }))), {
      ok: false,
      kind: "invalid_request",
    });
    assertEquals(await preparePhoto(postOf(JSON.stringify({ image: 7 }))), {
      ok: false,
      kind: "invalid_request",
    });
  },
);

Deno.test("text that is not padded base64 is not_a_photo", async () => {
  for (const image of ["", "=", "abc"]) {
    assertEquals(await preparePhoto(postImage(image)), { ok: false, kind: "not_a_photo" }, image);
  }
});

Deno.test(
  "characters outside base64 fail the request schema, which is an invalid request",
  async () => {
    assertEquals(await preparePhoto(postImage("QUJD!")), { ok: false, kind: "invalid_request" });
  },
);

Deno.test("a PNG is not_a_photo", async () => {
  assertEquals(await preparePhoto(postBytes(PNG_BYTES)), { ok: false, kind: "not_a_photo" });
});

Deno.test("a JPEG that ends before its frame is not_a_photo", async () => {
  const truncated = jpegOf().subarray(0, 12);

  assertEquals(await preparePhoto(postBytes(truncated)), { ok: false, kind: "not_a_photo" });
});

Deno.test("a JPEG with a frame and no scan, or with no end of image, is not_a_photo", async () => {
  for (const options of [
    { withScan: false },
    { withEnd: false },
    { withScan: false, withEnd: false },
  ]) {
    assertEquals(
      await preparePhoto(postBytes(jpegOf(options))),
      { ok: false, kind: "not_a_photo" },
      JSON.stringify(options),
    );
  }
});

Deno.test("a JPEG over the byte limit is too_large", async () => {
  const large = jpegOf({ entropy: new Array(PHOTO_MAX_BYTES + 1).fill(0x11) });

  assertEquals(await preparePhoto(postBytes(large)), { ok: false, kind: "too_large" });
});

Deno.test("a long edge over 1,600 px is too_large and one of exactly 1,600 is read", async () => {
  assertEquals(await preparePhoto(postBytes(jpegOf({ width: 2000, height: 1500 }))), {
    ok: false,
    kind: "too_large",
  });
  assertEquals(await preparePhoto(postBytes(jpegOf({ width: 1200, height: 1601 }))), {
    ok: false,
    kind: "too_large",
  });
  assertEquals((await preparePhoto(postBytes(jpegOf({ width: 1600, height: 900 })))).ok, true);
});

Deno.test("a JPEG whose size changes when its metadata is stripped is not_a_photo", async () => {
  const prepared = await preparePhoto(postBytes(jpegOf()), {
    strip: () => jpegOf({ width: 100, height: 100 }),
  });

  assertEquals(prepared, { ok: false, kind: "not_a_photo" });
});

Deno.test("the stripped bytes hold none of the metadata", async () => {
  const prepared = await preparePhoto(postBytes(jpegOf({ withExif: true })));

  assert(prepared.ok);
  assertFalse(atob(prepared.image).includes(String.fromCharCode(...exifBytes)));
});

// ---------------------------------------------------------------------------------------------------------
// The reader: the image call, then the food choice.

type RawAnswer = { image: string; items: { name: string; grams: number }[] };

const rice: RawAnswer["items"][number] = { name: "Test rice, boiled", grams: 180 };
const beans: RawAnswer["items"][number] = { name: "Test beans, tinned", grams: 90 };

const foodRow = (id: string, name: string, overrides: Partial<Food> = {}): Food => ({
  id,
  source: "user",
  source_ref: null,
  owner_id: userId,
  name,
  brand: null,
  barcode: null,
  basis: "per_100g",
  density_g_per_ml: null,
  kcal: 130,
  protein_g: 2.7,
  fat_g: 0.3,
  sat_fat_g: null,
  carbs_g: 28,
  sugars_g: null,
  fibre_g: 0.4,
  salt_g: null,
  micros: {},
  quality: {},
  food_group: null,
  fetched_at: null,
  deleted_at: null,
  created_at: "2026-12-07T10:00:00+00:00",
  ...overrides,
});

const portionRow = (foodId: string): FoodPortion => ({
  id: "00000000-0000-4000-8000-0000000000b1",
  food_id: foodId,
  owner_id: userId,
  label: "1 cup",
  grams: 160,
  ml: null,
  is_default: true,
  position: 0,
  created_at: "2026-12-07T10:00:00+00:00",
});

type Setup = {
  reader: ReturnType<typeof createPhotoReader>;
  generated: GenerationRequest<unknown>[];
  picked: FoodPickLine[][];
  pickTimeouts: number[];
  reported: unknown[];
  searched: (readonly string[])[];
  pickSignals: (AbortSignal | undefined)[];
  foodsRead: string[];
  /** The request's abort signal, for a test to fire at a step. */
  phone: AbortController;
};

type SetupOptions = {
  /** Fires the phone's signal inside this step, as a cancel that arrives while the step runs. */
  cancelDuring?: "generate" | "search" | "pick" | "read_food";
  /** Fires the phone's signal before the read starts. */
  cancelBefore?: boolean;
  model?: RawAnswer | { code: GenerationFailure } | { never: true };
  env?: Record<string, string>;
  found?: { id: string; name: string }[][];
  pick?: FoodPickOutcome | "throw";
  gone?: string[];
  readFails?: string[];
  searchFails?: boolean;
  deadlineMilliseconds?: number;
};

function setup(options: SetupOptions = {}): Setup {
  const {
    model = { image: "food", items: [rice, beans] },
    found = [[{ id: riceId, name: "Test rice, boiled" }], [{ id: beansId, name: "Test beans" }]],
    pick = { ok: true, picks: [] },
    gone = [],
  } = options;
  const generated: GenerationRequest<unknown>[] = [];
  const picked: FoodPickLine[][] = [];
  const pickTimeouts: number[] = [];
  const reported: unknown[] = [];
  const searched: (readonly string[])[] = [];
  const pickSignals: (AbortSignal | undefined)[] = [];
  const foodsRead: string[] = [];
  const phone = new AbortController();
  const cancelIf = (step: SetupOptions["cancelDuring"]) => {
    if (options.cancelDuring === step) {
      phone.abort();
    }
  };
  async function generate<Value>(
    request: GenerationRequest<Value>,
  ): Promise<GenerationOutcome<Value>> {
    generated.push(request);
    cancelIf("generate");
    if ("never" in model) {
      return await new Promise<never>(() => {});
    }
    if ("code" in model) {
      return { ok: false, code: model.code };
    }
    const value = request.read(model);
    return value === null
      ? { ok: false, code: "generation_failed" }
      : { ok: true, value, model: "claude-opus-5-5" };
  }
  const services: GenerationServices = { generate };
  const dependencies: PhotoReaderDependencies = {
    readEnv: (name) => options.env?.[name],
    generate: services.generate,
    pickFoods: (lines, pickOptions) => {
      picked.push([...lines]);
      pickTimeouts.push(pickOptions.timeoutMilliseconds);
      pickSignals.push(pickOptions.signal);
      cancelIf("pick");
      if (pick === "throw") {
        return Promise.reject(new Error("pick failed"));
      }
      // One pick for each line, the first candidate, unless the test scripted a pick.
      return Promise.resolve(
        pick.ok && pick.picks.length === 0
          ? { ok: true, picks: lines.map((_line, line) => ({ line, position: 0 })) }
          : pick,
      );
    },
    candidatesOf: (words) => {
      searched.push(words);
      cancelIf("search");
      if (options.searchFails === true) {
        return Promise.reject(new Error(`search failed for ${words.join(" ")}`));
      }
      return Promise.resolve(
        words.map((_word, index) =>
          (found[index] ?? []).map(({ id, name }) => ({ id, name, brand: null, source: "user" })),
        ),
      );
    },
    readFood: (foodId) => {
      foodsRead.push(foodId);
      cancelIf("read_food");
      if (options.readFails?.includes(foodId) === true) {
        return Promise.reject(new Error("database said: Test beans row"));
      }
      return Promise.resolve(
        gone.includes(foodId)
          ? null
          : {
              food: foodRow(foodId, `Food ${foodId.slice(-2)}`),
              portions: [portionRow(foodId)],
            },
      );
    },
    report: (_function, _code, caught) => reported.push(caught),
    deadlineMilliseconds: options.deadlineMilliseconds ?? 5_000,
  };
  if (options.cancelBefore === true) {
    phone.abort();
  }
  return {
    reader: createPhotoReader(dependencies),
    generated,
    picked,
    pickTimeouts,
    reported,
    searched,
    pickSignals,
    foodsRead,
    phone,
  };
}

const image = base64Of(jpegOf());
const read = (reader: Setup["reader"]) => reader({ userId, turnId, image });
const readFor = ({ reader, phone }: Setup) =>
  reader({ userId, turnId, image, signal: phone.signal });

Deno.test(
  "two foods that match come back matched, in the model's order, with their amounts",
  async () => {
    const { reader } = setup();

    const result = await read(reader);

    assert(result.kind === "foods");
    assertEquals(
      result.items.map((item) => [item.status, item.words, item.grams]),
      [
        ["matched", "Test rice, boiled", 180],
        ["matched", "Test beans, tinned", 90],
      ],
    );
    const [first, second] = result.items;
    assert(first?.status === "matched" && second?.status === "matched");
    assertEquals([first.food.id, second.food.id], [riceId, beansId]);
    assertEquals(first.portions.length, 1);
    assert(photoReadResultSchema.safeParse(result).success);
  },
);

Deno.test(
  "the image call is the photo route with the image, the prompt and the bounds",
  async () => {
    const { reader, generated } = setup();

    await read(reader);

    const [request] = generated;
    assertEquals(generated.length, 1);
    assertEquals(request?.route, "photo_read");
    assertEquals(request?.userId, userId);
    assertEquals(request?.turnId, turnId);
    assertEquals(request?.images, [image]);
    assertEquals(request?.system, PHOTO_READ_SYSTEM_PROMPT);
    assertEquals(request?.userContent, PHOTO_READ_USER_TEXT);
    assertEquals(request?.timeoutMilliseconds, PHOTO_READ_TIMEOUT_MS);
  },
);

Deno.test(
  "the model and effort come from the secrets, and an unknown value is Opus 5.5 at low",
  async () => {
    const cases: [Record<string, string>, string, string][] = [
      [{}, "claude-opus-5-5", "low"],
      [{ ASSISTANT_PHOTO_MODEL: "claude-haiku-5-5" }, "claude-haiku-5-5", "low"],
      [
        { ASSISTANT_PHOTO_MODEL: "gpt-nine", ASSISTANT_PHOTO_EFFORT: "extreme" },
        "claude-opus-5-5",
        "low",
      ],
      [{ ASSISTANT_PHOTO_EFFORT: " Medium " }, "claude-opus-5-5", "medium"],
    ];
    for (const [env, model, effort] of cases) {
      const { reader, generated } = setup({ env });

      await read(reader);

      assertEquals(
        [generated[0]?.model, generated[0]?.effort],
        [model, effort],
        JSON.stringify(env),
      );
    }
  },
);

Deno.test(
  "an item whose words match nothing is not_found beside the matched one, and is never offered to the pick",
  async () => {
    const { reader, picked } = setup({ found: [[{ id: riceId, name: "Test rice, boiled" }], []] });

    const result = await read(reader);

    assert(result.kind === "foods");
    assertEquals(
      result.items.map((item) => item.status),
      ["matched", "not_found"],
    );
    assertEquals(picked.length, 1);
    assertEquals(
      picked[0]?.map((line) => line.foodWord),
      ["Test rice, boiled"],
    );
  },
);

Deno.test(
  "with nothing found for any item no pick is made and every item is not_found",
  async () => {
    const { reader, picked } = setup({ found: [[], []] });

    const result = await read(reader);

    assertEquals(picked.length, 0);
    assert(result.kind === "foods");
    assertEquals(
      result.items.map((item) => item.status),
      ["not_found", "not_found"],
    );
  },
);

Deno.test("the pick says none for an item and that item is not_found", async () => {
  const { reader } = setup({
    pick: {
      ok: true,
      picks: [
        { line: 0, position: 0 },
        { line: 1, position: null },
      ],
    },
  });

  const result = await read(reader);

  assert(result.kind === "foods");
  assertEquals(
    result.items.map((item) => item.status),
    ["matched", "not_found"],
  );
});

Deno.test(
  "a pick that fails turns every item not_found, the kind is still foods, and one code-only line is logged",
  async () => {
    const spy = spyOnConsole();
    try {
      const { reader } = setup({ pick: { ok: false, code: "unreadable" } });

      const result = await read(reader);

      assert(result.kind === "foods");
      assertEquals(
        result.items.map((item) => item.status),
        ["not_found", "not_found"],
      );
      assertEquals(spy.lines.length, 1);
      assertStringIncludes(spy.lines[0] ?? "", "code=unreadable");
    } finally {
      spy.restore();
    }
  },
);

Deno.test("a pick that throws ends as failed, reported once", async () => {
  const { reader, reported } = setup({ pick: "throw" });

  assertEquals(await read(reader), { kind: "failed" });
  assertEquals(reported.length, 1);
});

Deno.test(
  "a pick that names a position the item was not offered is not_found, whatever the position",
  async () => {
    for (const position of [1, 5, -1, 0.5]) {
      const { reader } = setup({
        pick: {
          ok: true,
          picks: [
            { line: 0, position: 0 },
            { line: 1, position },
          ],
        },
      });

      const result = await read(reader);

      assert(result.kind === "foods");
      assertEquals(
        result.items.map((item) => item.status),
        ["matched", "not_found"],
        String(position),
      );
    }
  },
);

Deno.test(
  "a food that cannot be read is not_found beside the others, with one code-only log line",
  async () => {
    const spy = spyOnConsole();
    try {
      const { reader, reported } = setup({ readFails: [beansId] });

      const result = await read(reader);

      assert(result.kind === "foods");
      assertEquals(
        result.items.map((item) => item.status),
        ["matched", "not_found"],
      );
      assertEquals(spy.lines.length, 1);
      assertStringIncludes(spy.lines[0] ?? "", "code=food_read_failed");
      assertFalse(spy.lines.join("\n").includes("Test beans"));
      assertEquals(reported, []);
    } finally {
      spy.restore();
    }
  },
);

Deno.test("a food that is gone is not_found", async () => {
  const { reader } = setup({ gone: [beansId] });

  const result = await read(reader);

  assert(result.kind === "foods");
  assertEquals(
    result.items.map((item) => item.status),
    ["matched", "not_found"],
  );
});

Deno.test("the search is asked for the model's words, in order", async () => {
  const { reader, searched } = setup();

  await read(reader);

  assertEquals(searched, [["Test rice, boiled", "Test beans, tinned"]]);
});

Deno.test("no_food and unclear come back as those kinds with no search and no pick", async () => {
  for (const kind of ["no_food", "unclear"] as const) {
    const { reader, picked, searched } = setup({
      model: { image: kind, items: [rice] },
    });

    assertEquals(await read(reader), { kind });
    assertEquals([picked.length, searched.length], [0, 0]);
  }
});

Deno.test("a food answer with no items is unclear", async () => {
  const { reader } = setup({ model: { image: "food", items: [] } });

  assertEquals(await read(reader), { kind: "unclear" });
});

Deno.test("a refusal, a timeout and a failure are refused, timed_out and failed", async () => {
  const cases = [
    ["generation_refused", "refused"],
    ["generation_timeout", "timed_out"],
    ["generation_failed", "failed"],
  ] as const satisfies readonly (readonly [GenerationFailure, string])[];
  for (const [code, kind] of cases) {
    const { reader, searched } = setup({ model: { code } });

    assertEquals(await read(reader), { kind });
    assertEquals(searched.length, 0);
  }
});

Deno.test("an answer of 13 items, or an item with grams below 1, is failed whole", async () => {
  const thirteen = Array.from({ length: 13 }, (_unused, index) => ({
    name: `Test food ${index}`,
    grams: 50,
  }));
  for (const items of [thirteen, [rice, { name: "Test crumb", grams: 0 }]]) {
    const { reader } = setup({ model: { image: "food", items } });

    assertEquals(await read(reader), { kind: "failed" });
  }
});

Deno.test("past the route deadline the result is timed_out", async () => {
  const { reader } = setup({ model: { never: true }, deadlineMilliseconds: 30 });

  assertEquals(await read(reader), { kind: "timed_out" });
});

Deno.test("a search that throws ends as failed, reported once", async () => {
  const { reader, reported } = setup({ searchFails: true });

  assertEquals(await read(reader), { kind: "failed" });
  assertEquals(reported.length, 1);
});

Deno.test("the pick call is held to the photo pick timeout", async () => {
  const { reader, pickTimeouts } = setup();

  await read(reader);

  assertEquals(pickTimeouts, [PHOTO_PICK_TIMEOUT_MS]);
});

Deno.test("the photo and the food words never reach a log line or a report", async () => {
  const marker = newMarker();
  const photo = base64Of(jpegHoldingMarker(marker));
  const spy = spyOnConsole();
  try {
    const failing = setup({ searchFails: true });
    const picking = setup({ pick: { ok: false, code: "unreadable" } });
    const refused = setup({ model: { code: "generation_refused" } });
    const good = setup();
    const results = await Promise.all(
      [failing, picking, refused, good].map(({ reader }) =>
        reader({ userId, turnId, image: photo }),
      ),
    );

    assertEquals(
      results.map((result) => result.kind),
      ["failed", "foods", "refused", "foods"],
    );
    const everything = [
      ...spy.lines,
      JSON.stringify([failing, picking, refused, good].map((each) => each.reported)),
    ].join("\n");
    assertFalse(everything.includes(marker));
    assertFalse(everything.includes(photo));
    for (const word of ["Test rice", "Test beans"]) {
      assertFalse(everything.includes(word), word);
    }
  } finally {
    spy.restore();
  }
});

// ---------------------------------------------------------------------------------------------------------
// A read the phone cancelled (ADR 0006, Amendment 11): the read stops, and says so once.

Deno.test("the phone's signal is handed to the image call and to the pick call", async () => {
  const test = setup();

  await readFor(test);

  assertEquals(test.generated[0]?.signal, test.phone.signal);
  assertEquals(test.pickSignals, [test.phone.signal]);
});

Deno.test("a read with no signal hands none on, as before", async () => {
  const test = setup();

  await read(test.reader);

  assertEquals(test.generated[0]?.signal, undefined);
  assertEquals(test.pickSignals, [undefined]);
});

Deno.test(
  "a phone that went before the read began gets no call, no search and no pick",
  async () => {
    const test = setup({ cancelBefore: true });
    const spy = spyOnConsole();
    try {
      const result = await readFor(test);

      assertEquals(result, { kind: "failed" });
      assertEquals([test.generated, test.searched, test.picked, test.foodsRead], [[], [], [], []]);
      assertEquals(test.reported, []);
      assertEquals(spy.lines.length, 1);
    } finally {
      spy.restore();
    }
  },
);

Deno.test(
  "a cancel during the image call stops the read: no search, no pick, no food reads",
  async () => {
    const test = setup({ cancelDuring: "generate" });

    await readFor(test);

    assertEquals([test.searched, test.picked, test.foodsRead], [[], [], []]);
  },
);

Deno.test("a cancel during the search stops the read before the pick", async () => {
  const test = setup({ cancelDuring: "search" });

  await readFor(test);

  assertEquals([test.picked, test.foodsRead], [[], []]);
});

Deno.test("a cancel during the pick stops the read before any food is read", async () => {
  const test = setup({ cancelDuring: "pick" });

  await readFor(test);

  assertEquals(test.foodsRead, []);
});

Deno.test(
  "a stopped read is not reported, and logs one line that holds nothing of the person",
  async () => {
    const marker = newMarker();
    for (const cancelDuring of ["generate", "search", "pick"] as const) {
      // The image call of the first case ends in the failure a call the phone ended comes back as.
      const test = setup({
        cancelDuring,
        ...(cancelDuring === "generate" ? { model: { code: "generation_failed" as const } } : {}),
      });
      const spy = spyOnConsole();
      try {
        const result = await test.reader({
          userId,
          turnId,
          image: base64Of(jpegHoldingMarker(marker)),
          signal: test.phone.signal,
        });

        assertEquals(result, { kind: "failed" });
        assertEquals(test.reported, [], cancelDuring);
        assertEquals(spy.lines.length, 1, cancelDuring);
        const [line = ""] = spy.lines;
        assertStringIncludes(line, "photo read stopped");
        for (const secret of [userId, marker, "Test rice", "Test beans"]) {
          assertFalse(line.includes(secret), secret);
        }
      } finally {
        spy.restore();
      }
    }
  },
);

Deno.test("a step that throws after the cancel is a stop, not a failure to report", async () => {
  const test = setup({ cancelDuring: "search", searchFails: true });
  const spy = spyOnConsole();
  try {
    await readFor(test);

    assertEquals(test.reported, []);
    assertEquals(spy.lines.length, 1);
  } finally {
    spy.restore();
  }
});

Deno.test("a read that finished before the phone went is the result it was", async () => {
  const test = setup({ cancelDuring: "read_food" });

  const result = await readFor(test);

  assertEquals(result.kind, "foods");
});

Deno.test("a signal that never fires changes nothing", async () => {
  const test = setup();

  const result = await readFor(test);

  assertEquals(result.kind, "foods");
  assertEquals(test.reported, []);
});

Deno.test("a pick the phone ended is not logged as a failed pick", async () => {
  const test = setup({ cancelDuring: "pick", pick: { ok: false, code: "failed" } });
  const spy = spyOnConsole();
  try {
    await readFor(test);

    assertEquals(spy.lines.length, 1);
    assertStringIncludes(spy.lines[0] ?? "", "photo read stopped");
  } finally {
    spy.restore();
  }
});
