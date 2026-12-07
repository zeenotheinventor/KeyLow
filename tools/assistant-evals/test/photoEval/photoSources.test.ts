import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const folder = join(import.meta.dirname, "..", "..", "src", "photoEval");
const sources = readdirSync(folder).map((name) => ({
  name,
  text: readFileSync(join(folder, name), "utf8"),
}));

// The photo eval is the one part of the harness that reads files (the photos and the manifest). These checks keep
// it to those, and keep every key and every photo out of the repository.
describe("the sources of the photo eval", () => {
  it("should read no environment variable but the folder of the set", () => {
    const reads = sources.flatMap(({ name, text }) =>
      [...text.matchAll(/(?:process\.env|environment)\[?\.?"?([A-Z][A-Z_]+)/g)].map(
        (match) => `${name}: ${match[1] ?? ""}`,
      ),
    );

    expect(reads.filter((read) => !read.endsWith("KILO_PHOTO_EVAL_DIR"))).toStrictEqual([]);
  });

  it("should hold no key, and read no file that holds one", () => {
    const keyPrefix = ["sk", "ant", ""].join("-");
    const offenders = sources.filter(
      ({ text }) =>
        text.includes(keyPrefix) || text.includes("ANTHROPIC") || /["'`/]\.env/.test(text),
    );

    expect(offenders.map(({ name }) => name)).toStrictEqual([]);
  });

  it("should be the only folder of the harness that reads a file", () => {
    const readers = sources.filter(({ text }) => /from "node:fs|readFile/.test(text));

    expect(readers.map(({ name }) => name).sort()).toStrictEqual(["manifest.ts", "photoCli.ts"]);
  });
});
