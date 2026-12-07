import { mkdir, readdir, readFile, symlink } from "node:fs/promises";
import { join } from "node:path";

import { base64ToBytes, readJpeg } from "@keylow/core";
import { describe, expect, it, vi } from "vitest";

import {
  solidJpeg,
  solidPng,
  temporaryFolder,
  validFolder,
  validManifest,
  writeInto,
} from "./support.ts";
import {
  DEFAULT_BUDGET_USD,
  DEFAULT_PHOTO_EVAL_DIR,
  MAXIMUM_BUDGET_USD,
  runPhotoCli,
} from "../../src/photoEval/photoCli.ts";

import type { PhotoSession, UsageRow } from "../../src/photoEval/runner.ts";

const openNothing = () => Promise.reject(new Error("The session must not open"));

const noFoodAnswer = { kind: "no_food" };

// Every photo is answered no food and leaves two fresh usage rows: the image call on the model and the Haiku pick.
function fakeSession(model = "claude-opus-5-5") {
  const rows: UsageRow[] = [];
  const close = vi.fn(() => Promise.resolve());
  const session: PhotoSession = {
    postPhoto: () => {
      const n = rows.length;
      rows.push({ id: `${n}`, model, costUsdMicros: 20_000 });
      rows.push({ id: `${n + 1}`, model: "claude-haiku-5-5", costUsdMicros: 1_000 });
      return Promise.resolve(noFoodAnswer);
    },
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

  it("should cap the budget at USD 5, the largest choice of the workflow", () => {
    expect(MAXIMUM_BUDGET_USD).toBe(5);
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
    [["--budget-usd=-1"], "--budget-usd must be a number above 0"],
    [["--budget-usd", "5.01"], "--budget-usd must be at most USD 5"],
    [["--budget-usd", "100"], "--budget-usd must be at most USD 5"],
    [["--nonsense"], "Unknown or incomplete option"],
  ])("should refuse %j with a message and open nothing", async (args, message) => {
    const output = await runPhotoCli(args, {}, { openSession: openNothing, now: at });

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain(message);
    expect(output.stdout).toBe("");
  });

  it("should require --effort on a run, because the usage rows cannot confirm it", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(["--dir", folder], {}, { openSession: openNothing, now: at });

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("--effort is required for a run");
    expect(output.stdout).toBe("");
  });

  it("should not require --effort to validate", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--validate-only", "--dir", folder],
      {},
      { openSession: openNothing, now: at },
    );

    expect(output.exitCode).toBe(0);
  });

  it("should accept a budget of exactly the cap", async () => {
    const folder = await validFolder();
    const { session } = fakeSession();

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--budget-usd", "5"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(0);
  });

  it("should refuse a budget above the cap before any session opens or photo is read", async () => {
    const folder = await temporaryFolder();
    const openSession = vi.fn(openNothing);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--budget-usd", "6"],
      {},
      { openSession, now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("at most USD 5");
    expect(openSession).not.toHaveBeenCalled();
  });

  it("should name the cap in its help", async () => {
    const output = await runPhotoCli(["--help"], {}, { openSession: openNothing, now: at });

    expect(output.stdout).toContain("at most USD 5");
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
      ["--dir", folder, "--effort", "low"],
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
      ["--dir", folder, "--effort", "low"],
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

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: openNothing, now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("photos/001.jpg");
  });

  it("should turn a session that will not open into a message", async () => {
    const folder = await validFolder();

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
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
      ["--dir", folder, "--effort", "low"],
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

// A session that answers each photo with the next canned answer, and has an Opus image row for each.
function scriptedSession(answers: unknown[], postFailsAt?: number) {
  let posted = 0;
  const rows: UsageRow[] = [];
  const close = vi.fn(() => Promise.resolve());
  const session: PhotoSession = {
    postPhoto: () => {
      const index = posted;
      posted += 1;
      if (postFailsAt === index) {
        return Promise.reject(new DOMException("this message is not printed", "TimeoutError"));
      }
      rows.push({ id: `a-${index}`, model: "claude-opus-5-5", costUsdMicros: 20_000 });
      rows.push({ id: `b-${index}`, model: "claude-haiku-5-5", costUsdMicros: 1_000 });
      return Promise.resolve(answers[index]);
    },
    readUsage: () => Promise.resolve(rows),
    close,
  };
  return { session, close };
}

describe("runPhotoCli with a run that ends early", () => {
  const reportsOf = async (folder: string) => {
    const written = (await readdir(join(folder, "reports"))).sort();
    const [json = "", markdown = ""] = await Promise.all(
      written.map((name) => readFile(join(folder, "reports", name), "utf8")),
    );
    return { json, markdown };
  };

  it("should write both reports marked partial, remove the user and exit 1 when the route answers a notice", async () => {
    const folder = await validFolder();
    const { session, close } = scriptedSession([
      { kind: "no_food" },
      { kind: "notice", notice: { code: "resting", resumesOn: "2026-12-31" } },
    ]);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("PARTIAL RUN");
    expect(output.stderr).toContain("1 of 2 photos");
    expect(output.stderr).toContain("notice resting");
    expect(close).toHaveBeenCalledTimes(1);
    const { json, markdown } = await reportsOf(folder);
    expect(markdown).toContain("PARTIAL RUN");
    expect(markdown).toContain("1 of 2 photos");
    expect(JSON.parse(json)).toMatchObject({ partial: { done: 1, total: 2 } });
  });

  it("should write the reports and exit 1 when a call throws after a photo, naming the class of the error", async () => {
    const folder = await validFolder();
    const { session, close } = scriptedSession([{ kind: "no_food" }], 1);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("TimeoutError");
    expect(output.stderr).not.toContain("this message is not printed");
    expect(close).toHaveBeenCalledTimes(1);
    expect((await reportsOf(folder)).markdown).toContain("TimeoutError");
  });

  it("should end a run that reached the budget the same way", async () => {
    const folder = await validFolder();
    const { session } = scriptedSession([{ kind: "no_food" }, { kind: "no_food" }]);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--budget-usd", "0.01"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("the budget was reached");
    expect((await reportsOf(folder)).markdown).toContain("PARTIAL RUN");
  });

  it("should write no report and exit 1 when the first photo throws", async () => {
    const folder = await validFolder();
    const { session, close } = scriptedSession([], 0);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(close).toHaveBeenCalledTimes(1);
    await expect(readdir(join(folder, "reports"))).rejects.toThrow();
  });
});

describe("runPhotoCli --out", () => {
  const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");

  it.each([
    ["inside the repository", ["tools", "photo-reports-that-must-not-exist"]],
    ["the repository itself", []],
  ])(
    "should refuse a folder %s and open nothing, because the repository is public",
    async (_name, parts) => {
      const folder = await validFolder();
      const out = join(repositoryRoot, ...parts);

      const output = await runPhotoCli(
        ["--dir", folder, "--effort", "low", "--out", out],
        {},
        { openSession: openNothing, now: at },
      );

      expect(output.exitCode).toBe(1);
      expect(output.stderr).toContain("--out must be outside the repository");
      await expect(
        readdir(join(repositoryRoot, "tools", "photo-reports-that-must-not-exist")),
      ).rejects.toThrow();
    },
  );

  it("should refuse a folder outside the repository that is a link into it", async () => {
    const folder = await validFolder();
    const elsewhere = await temporaryFolder();
    await symlink(join(repositoryRoot, "tools"), join(elsewhere, "linked"));

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--out", join(elsewhere, "linked", "reports")],
      {},
      { openSession: openNothing, now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("--out must be outside the repository");
  });

  it("should accept a folder outside the repository that does not exist yet", async () => {
    const folder = await validFolder();
    const out = join(await temporaryFolder(), "later", "reports");
    const { session } = fakeSession();

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--out", out],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect(output.exitCode).toBe(0);
    expect(await readdir(out)).toHaveLength(2);
  });
});

describe("runPhotoCli waiting for a late row", () => {
  it("should hand the pause to the runner, so a timed_out photo is read again", async () => {
    const folder = await validFolder();
    const { session } = scriptedSession([{ kind: "timed_out" }, { kind: "no_food" }]);
    const pause = vi.fn(() => Promise.resolve());

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(session), now: at, pause },
    );

    expect(output.exitCode).toBe(0);
    expect(pause).toHaveBeenCalledTimes(1);
  });
});

describe("runPhotoCli when the eval user cannot be removed", () => {
  const LIBRARY_TEXT = "library text about the database";
  const withFailingClose = (session: PhotoSession): PhotoSession => ({
    ...session,
    close: () => Promise.reject(new Error(LIBRARY_TEXT)),
  });
  const reportFiles = async (folder: string) => {
    const names = (await readdir(join(folder, "reports"))).sort();
    const [json = "", markdown = ""] = await Promise.all(
      names.map((name) => readFile(join(folder, "reports", name), "utf8")),
    );
    return { names, json, markdown };
  };

  it("should still write the reports of a complete run, mark them and exit 1 with one fixed line", async () => {
    const folder = await validFolder();
    const { session } = fakeSession();

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(withFailingClose(session)), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain(
      "The eval user could not be removed and must be removed by hand.",
    );
    expect(output.stderr).not.toContain(LIBRARY_TEXT);
    const { names, json, markdown } = await reportFiles(folder);
    expect(names).toStrictEqual([
      "claude-opus-5-5-low-2026-12-07T16-30-05Z.json",
      "claude-opus-5-5-low-2026-12-07T16-30-05Z.md",
    ]);
    expect(JSON.parse(json)).toMatchObject({ complete: true, userNotRemoved: true });
    expect(markdown).toContain("The eval user could not be removed and must be removed by hand.");
  });

  it("should write the reports of a partial run with both marks", async () => {
    const folder = await validFolder();
    const { session } = scriptedSession([{ kind: "no_food" }], 1);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(withFailingClose(session)), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("PARTIAL RUN");
    expect(output.stderr).toContain("must be removed by hand");
    expect(output.stderr).not.toContain(LIBRARY_TEXT);
    const { names, json, markdown } = await reportFiles(folder);
    expect(names.every((name) => name.includes("-partial."))).toBe(true);
    expect(JSON.parse(json)).toMatchObject({ complete: false, userNotRemoved: true });
    expect(markdown).toContain("PARTIAL RUN");
    expect(markdown).toContain("must be removed by hand");
  });

  it("should report the original error on a hard stop, add the fixed line and never the close error", async () => {
    const folder = await validFolder();
    const { session } = scriptedSession([], 0);

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(withFailingClose(session)), now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("The photo eval stopped: ");
    expect(output.stderr).toContain("must be removed by hand");
    expect(output.stderr).not.toContain(LIBRARY_TEXT);
    await expect(readdir(join(folder, "reports"))).rejects.toThrow();
  });

  it("should name a complete run's reports with no -partial suffix", async () => {
    const folder = await validFolder();
    const { session } = fakeSession();

    await runPhotoCli(
      ["--dir", folder, "--effort", "low"],
      {},
      { openSession: () => Promise.resolve(session), now: at },
    );

    expect((await readdir(join(folder, "reports"))).some((name) => name.includes("partial"))).toBe(
      false,
    );
  });
});

describe("runPhotoCli --out inside another repository", () => {
  it("should refuse a folder under any folder that holds a .git entry", async () => {
    const folder = await validFolder();
    const other = await temporaryFolder();
    await mkdir(join(other, ".git"));

    const output = await runPhotoCli(
      ["--dir", folder, "--effort", "low", "--out", join(other, "reports")],
      {},
      { openSession: openNothing, now: at },
    );

    expect(output.exitCode).toBe(1);
    expect(output.stderr).toContain("--out must be outside the repository");
    await expect(readdir(join(other, "reports"))).rejects.toThrow();
  });
});
