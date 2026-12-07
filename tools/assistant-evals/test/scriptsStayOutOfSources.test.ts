import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const sourceFolder = join(import.meta.dirname, "..", "src");

const sourceFiles = readdirSync(sourceFolder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(?:ts|tsx|mjs|js)$/.test(entry.name))
  .map((entry) => join(entry.parentPath, entry.name));

describe("the build tools of the eval package", () => {
  it("should never be imported by a source file, so a build tool cannot become part of what scores a model", () => {
    // Only a path that climbs straight to this package's own scripts folder. packages/db/scripts is another package's.
    const importers = sourceFiles.filter((file) =>
      /(?:from|import)\s*\(?\s*["'](?:\.\.\/)+scripts\//.test(readFileSync(file, "utf8")),
    );

    expect(importers).toStrictEqual([]);
  });
});
