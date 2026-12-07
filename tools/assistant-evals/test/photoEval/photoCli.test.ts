import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { base64ToBytes, readJpeg } from "@keylow/core";
import { describe, expect, it, vi } from "vitest";

import { solidJpeg, solidPng, validFolder, validManifest, writeInto } from "./support.ts";
import {
  DEFAULT_BUDGET_USD,
  DEFAULT_PHOTO_EVAL_DIR,
  runPhotoCli,
} from "../../src/photoEval/photoCli.ts";

import type { PhotoSession, UsageRow } from "../../src/photoEval/runner.ts";

const openNothing = () => Promise.reject(new Error("The session must not open"));

const noFoodAnswer = { kind: "no_food" };

function fakeSession(model = "claude-opus-5-5") {
  const rows: UsageRow[] = [
    { id: "1", model, costUsdMicros: 20_000 },
    { id: "2", model: "claude-haiku-5-5", costUsdMicros: 1_000 },
  ];
  const close = vi.fn(() => Promise.resolve());
  const session: PhotoSession = {
    postPhoto: () => Promise.resolve(noFoodAnswer),
    readUsage: () => Promise.resolve(rows),
    close,
  };
  return { session, close };
}

const at = () => Date.UTC(2026, 11, 7, 16, 30, 5);

describe("the defaults", () => {
  it("should read the set from the folder next to the worktrees", () => {
    expect(DEFAULT_PHOTO_EVAL_DIR).toBe("/Users/dmazino/workspace/keylow-wt/photo-eval");
  });

  it("should spend at most USD 3", () => {
    expect(DEFAULT_BUDGET_USD).toBe(3);
  });
});

describe("runPhotoCli with --validate-only", () => {
  it("should exit 0 for a valid manifest and call nothing", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output).toStrictEqual({
      exitCode: 0,
      stdout: "The manifest is valid: 2 photos (1 food, 1 no_food, 0 unclear).",
      stderr: "",
    });
  });

  it("should take the folder from KILO_PHOTO_EVAL_DIR when --dir is left out", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--validate-only"],
      { KILO_PHOTO_EVAL_DIR: folder },
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(0);
  });

  it("should prefer --dir to the environment variable", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      { KILO_PHOTO_EVAL_DIR: "/nonexistent-photo-eval-folder" },
      { openSession: openNothing, now: at },
    );

    expect(output.exitCode).toBe(0);
  });

  it("should accept the lone double dash pnpm passes on", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--", "--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(0);
  });

  it("should exit 1 naming the file and the field for a missing file", async () => {
    const folder = await validFolder();
    await writeInto(
      folder,
      "manifest.json",
      JSON.stringify({
        ...validManifest,
        photos: [{ ...validManifest.photos[0], file: "photos/007.jpg" }],
      }),
    );

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("photos/007.jpg: file: the photo is missing");
  });

  it("should exit 1 naming the file and the field for a PNG", async () => {
    const folder = await validFolder();
    await writeInto(folder, "photos/002.jpg", await solidPng(8, 8));

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("photos/002.jpg: file: the photo is not a JPEG");
  });

  it("should exit 1 naming the file and the field for a negative weight, and never the food", async () => {
    const folder = await validFolder();
    const [first, second] = validManifest.photos;
    await writeInto(
      folder,
      "manifest.json",
      JSON.stringify({
        ...validManifest,
        photos: [
          { ...first, items: [{ name: "Test rice", aliases: [], grams: -1, visible: true }] },
          second,
        ],
      }),
    );

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("photos/001.jpg: items[0].grams: must be above 0");
    expect(output.stderr).not.toContain("Test rice");
  });

  it("should exit 1 naming the field for a wrong version", async () => {
    const folder = await validFolder();
    await writeInto(folder, "manifest.json", JSON.stringify({ ...validManifest, version: 2 }));

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      {
        openSession: openNothing,
        now: at,
      },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("manifest.json: version: must be 1");
  });
});

describe("runPhotoCli options", () => {
  it.each([
    [["--model", "claude-sonnet-9"], "--model must be one of claude-opus-5-5, claude-haiku-5-5"],
    [["--effort", "extreme"], "--effort must be one of low, medium"],
    [["--budget-usd", "0"], "--budget-usd must be a number above 0"],
    [["--budget-usd", "lots"], "--budget-usd must be a number above 0"],
    [["--nonsense"], "Unknown or incomplete option"],
  ])("should refuse %j with a message and open nothing", async (args, message) => {
    const output = await runPhotoCli(args, {}, { openSession: openNothing, now: at });

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain(message);
    expect(output.stdout).toBe("");
  });

  it("should print its help and exit 0", async () => {
    const output = await runPhotoCli(["--help"], {}, { openSession: openNothing, now: at });

    expect(output.exitCode).toBe(0);
    expect(output.stdout).toContain("--validate-only");
    expect(output.stdout).toContain("KILO_PHOTO_EVAL_DIR");
  });
});

describe("runPhotoCli run", () => {
  it("should score the photos, write the JSON and the Markdown to <dir>/reports and remove the user", async () => {
    const folder = await validFolder();
    const { session, close } = fakeSession();

    const output = await runPhotoCli(
      ["--dir", folder],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(0);
    expect(output.stderr).toBe("");
    expect(close).toHaveBeenCalledTimes(1);
    const written = await readdir(join(folder, "reports"));
    expect(written.sort()).toStrictEqual([
      "claude-opus-5-5-low-2026-12-07T16-30-05Z.json",
      "claude-opus-5-5-low-2026-12-07T16-30-05Z.md",
    ]);
    const markdown = await readFile(join(folder, "reports", written[1] ?? ""), "utf8");
    expect(markdown).toContain("photos/001.jpg");
    expect(markdown).not.toContain("Test rice");
    expect(output.stdout).toContain("2 photos run");
    expect(output.stdout).toContain("claude-opus-5-5-low-2026-12-07T16-30-05Z");
  });

  it("should write to --out and name the model and effort it was given", async () => {
    const folder = await validFolder();
    const out = await validFolder();
    const { session } = fakeSession("claude-haiku-5-5");

    const output = await runPhotoCli(
      ["--dir", folder, "--out", out, "--model", "claude-haiku-5-5", "--effort", "medium"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(0);
    expect(await readdir(out)).toContain("claude-haiku-5-5-medium-2026-12-07T16-30-05Z.md");
  });

  it("should exit 1 with both models named, write no report and remove the user, when the model differs", async () => {
    const folder = await validFolder();
    const { session, close } = fakeSession("claude-haiku-5-5");

    const output = await runPhotoCli(
      ["--dir", folder],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("claude-haiku-5-5");
    expect(output.stderr).toContain("claude-opus-5-5");
    expect(close).toHaveBeenCalledTimes(1);
    await expect(readdir(join(folder, "reports"))).rejects.toThrow();
  });

  it("should not open a session when the manifest is wrong", async () => {
    const folder = await validFolder();
    await writeInto(folder, "photos/001.jpg", await solidPng(8, 8));

    const output = await runPhotoCli(["--dir", folder], {}, { openSession: openNothing, now: at });

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("photos/001.jpg");
  });

  it("should turn a session that will not open into a message", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--dir", folder],
      {},
      {
        openSession: () => Promise.reject(new Error("The local stack is not running")),
        now: at,
      },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("The local stack is not running");
    expect(output.stderr).not.toContain("    at ");
  });

  it("should send the photo the way the app does, a JPEG no longer than 1,280 px", async () => {
    const folder = await validFolder();
    await writeInto(folder, "photos/001.jpg", await solidJpeg(4000, 3000));
    const { session } = fakeSession();
    const postPhoto = vi.fn(session.postPhoto);

    await runPhotoCli(
      ["--dir", folder],
      {},
      {
        openSession: () => Promise.resolve({ ...session, postPhoto }),
        now: at,
      },
    );

    const [image] = postPhoto.mock.calls[0] ?? [];
    const sent = base64ToBytes(image ?? "");
    expect(sent === null ? null : readJpeg(sent)).toStrictEqual({
      ok: true,
      width: 1280,
      height: 960,
    });
  });
});
