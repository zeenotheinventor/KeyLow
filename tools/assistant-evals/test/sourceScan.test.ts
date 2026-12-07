import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const packageRoot = join(import.meta.dirname, "..");

const filesUnder = (folder: string): string[] =>
  readdirSync(join(packageRoot, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => join(entry.parentPath, entry.name));

const sourceFiles = [...filesUnder("src"), ...filesUnder("fixtures")];

// The one file that may read files. The photo eval must read weighed meal photos from a folder outside the
// repository, and all of its file access is contained in this file. test/photoEval/photoSources.test.ts keeps
// every other photo eval file away from the file system. The owner approved this exemption on 2026-12-07 (KEY-1168).
// Paths are compared whole, from the package root, so another file that merely ends the same way is not exempt.
const FILE_ACCESS_ALLOWED = [join(packageRoot, "src", "photoEval", "photoFiles.ts")];

describe("the sources of the eval harness", () => {
  it("should allow file access in exactly one file, so a second is a deliberate edit", () => {
    expect(FILE_ACCESS_ALLOWED).toHaveLength(1);
  });

  it("should never read a file, so a key file cannot be read", () => {
    const readers = sourceFiles.filter(
      (file) =>
        !FILE_ACCESS_ALLOWED.includes(file) &&
        /from "node:fs|from "fs"|readFile/.test(readFileSync(file, "utf8")),
    );

    expect(readers).toStrictEqual([]);
  });

  it("should hold no Anthropic key", () => {
    // Built from parts, so this file does not contain the prefix it looks for.
    const keyPrefix = ["sk", "ant", ""].join("-");
    const withKey = [...sourceFiles, ...filesUnder("test")].filter((file) =>
      readFileSync(file, "utf8").includes(keyPrefix),
    );

    expect(withKey).toStrictEqual([]);
  });
});
