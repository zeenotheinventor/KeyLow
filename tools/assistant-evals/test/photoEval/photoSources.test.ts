import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const folder = join(import.meta.dirname, "..", "..", "src", "photoEval");
const sources = readdirSync(folder).map((name) => ({
  name,
  text: readFileSync(join(folder, name), "utf8"),
}));

// The photo eval holds the photos and a manifest of weighed meals, so every read and write of a file goes through
// one module and nothing else touches the disk, the environment or a key. These checks pin that shape, and the
// patterns are themselves tested against the forms an earlier, weaker set of patterns let through.

const FILE_ACCESS: readonly RegExp[] = [
  /from\s+["'](?:node:)?fs(?:\/promises)?["']/,
  /import\(\s*["'`](?:node:)?fs/,
  /\brequire\s*\(/,
  /getBuiltinModule/,
  /createReadStream|createWriteStream/,
  /\b(?:readFile|readFileSync|readdir|readdirSync|writeFile|writeFileSync|appendFile|mkdir|open|openSync|opendir|readlink|realpath|stat|lstat|access|copyFile|rename|rm|unlink)\s*\(/,
  // A path handed to sharp is a file read. Only the buffer parameter `source` may be.
  /\bsharp\(\s*(?!source\b)/,
];

const ENVIRONMENT_ACCESS: readonly RegExp[] = [
  /process\.env\s*\[/,
  /=\s*process\.env\b/,
  /\.\.\.\s*(?:process\.env|environment)\b/,
  /Object\.\w+\(\s*(?:process\.env|environment)\b/,
  /\benvironment\s*\[(?!\s*"KILO_PHOTO_EVAL_DIR"\s*\])/,
  /\benvironment\??\.\w/,
];

// Only cli.ts may name `process` (argv, env, the exit code), and photoFiles.ts holds none of these either. Nothing
// else may reach the system through a back door, nor load a module whose name is computed.
const SYSTEM_ACCESS: readonly RegExp[] = [
  /\bprocess\b/,
  /child_process/,
  /\bbinding\s*\(/,
  /Bun\.file/,
  /\bimport\s*\(\s*(?!["'][^"'`$]*["']\s*\))/,
];

const matchesAny = (patterns: readonly RegExp[], text: string) =>
  patterns.some((pattern) => pattern.test(text));

describe("the patterns of this file", () => {
  it.each([
    "import { readFile } from 'node:fs/promises';",
    "import { readFile } from 'fs';",
    'const fs = await import("node:fs");',
    'const fs = process.getBuiltinModule("fs");',
    "const stream = createReadStream(path);",
    "const handle = await open(path);",
    "await sharp(path).toBuffer();",
    'await sharp("photo.jpg").toBuffer();',
    "await sharp(join(folder, file)).toBuffer();",
    "const text = readFileSync(path);",
    'const fs = require("node:fs");',
  ])("should catch the file access in %j", (line) => {
    expect(matchesAny(FILE_ACCESS, line)).toBe(true);
  });

  it.each([
    "await sharp(source).rotate().toBuffer();",
    "const session = await openSession();",
    "const outcome = await runPhotoEval(options);",
  ])("should let %j through", (line) => {
    expect(matchesAny(FILE_ACCESS, line)).toBe(false);
  });

  it.each([
    "const key = process.env[name];",
    "const { ANTHROPIC_API_KEY } = process.env;",
    "const copy = { ...process.env };",
    "const all = Object.entries(process.env);",
    "const all = Object.entries(environment);",
    "const other = environment[name];",
    'const other = environment["OTHER"];',
    "const home = environment.HOME;",
  ])("should catch the environment access in %j", (line) => {
    expect(matchesAny(ENVIRONMENT_ACCESS, line)).toBe(true);
  });

  it("should let the one variable the command reads through", () => {
    expect(
      matchesAny(ENVIRONMENT_ACCESS, '(environment["KILO_PHOTO_EVAL_DIR"] ?? "").trim()'),
    ).toBe(false);
  });
});

describe("the sources of the photo eval", () => {
  it("should read and write files in one module only, photoFiles.ts", () => {
    const accessors = sources.filter(({ text }) => matchesAny(FILE_ACCESS, text));

    expect(accessors.map(({ name }) => name)).toStrictEqual(["photoFiles.ts"]);
  });

  it("should read no environment variable but the folder of the set, and only in the command", () => {
    const offenders = sources.filter(({ text }) => matchesAny(ENVIRONMENT_ACCESS, text));
    const reads = sources.flatMap(({ name, text }) =>
      [...text.matchAll(/process\.env\b[^,)\s]*/g)].map((match) => `${name}: ${match[0]}`),
    );

    expect(offenders.map(({ name }) => name)).toStrictEqual([]);
    expect(reads).toStrictEqual(["cli.ts: process.env"]);
  });

  it("should reach the system only in cli.ts, and load only modules named by a string", () => {
    const offenders = sources.filter(
      ({ name, text }) =>
        matchesAny(SYSTEM_ACCESS.slice(1), text) ||
        (name !== "cli.ts" && matchesAny(SYSTEM_ACCESS.slice(0, 1), text)),
    );

    expect(offenders.map(({ name }) => name)).toStrictEqual([]);
  });

  it("should hold no key, and name no file that holds one", () => {
    const keyPrefix = ["sk", "ant", ""].join("-");
    const offenders = sources.filter(
      ({ text }) =>
        text.includes(keyPrefix) || text.includes("ANTHROPIC") || /["'`/]\.env/.test(text),
    );

    expect(offenders.map(({ name }) => name)).toStrictEqual([]);
  });
});

describe("photoFiles.ts", () => {
  const photoFiles = sources.find(({ name }) => name === "photoFiles.ts")?.text ?? "";
  const imports = [...photoFiles.matchAll(/import\s+([^;]*?)\s+from\s+["']([^"']+)["']/gs)].map(
    ([, what = "", from = ""]) => ({ what, from }),
  );

  it("should import only named functions from node:fs/promises and node:path", () => {
    expect(imports.map(({ from }) => from).sort()).toStrictEqual(["node:fs/promises", "node:path"]);
    for (const { what } of imports) {
      expect(what).toMatch(/^\{[^}]*\}$/);
    }
  });

  it("should hold no environment, key or secret word", () => {
    for (const word of ["process", "ANTHROPIC", "SUPABASE", "SERVICE_ROLE", ".env"]) {
      expect(photoFiles).not.toContain(word);
    }
  });
});
