import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { temporaryFolder, validFolder, writeInto } from "./support.ts";
import {
  readManifestText,
  readPhotoBytes,
  resolveFolder,
  writeReports,
} from "../../src/photoEval/photoFiles.ts";

const SECRET = "text-inside-a-file-that-must-never-be-echoed";

describe("readManifestText", () => {
  it("should return the text of manifest.json", async () => {
    const folder = await validFolder();

    expect(await readManifestText(folder)).toContain('"version":1');
  });

  it("should reject when there is no manifest", async () => {
    await expect(readManifestText(await temporaryFolder())).rejects.toThrow();
  });
});

describe("readPhotoBytes", () => {
  it("should read a photo named as the manifest names it, under photos/", async () => {
    const folder = await validFolder();

    const bytes = await readPhotoBytes(folder, "photos/001.jpg");

    expect(bytes).toStrictEqual(new Uint8Array(await readFile(join(folder, "photos/001.jpg"))));
  });

  it("should read a photo named by its bare file name", async () => {
    const folder = await validFolder();

    const bytes = await readPhotoBytes(folder, "001.jpg");

    expect(bytes.length).toBeGreaterThan(0);
  });

  it("should refuse a path that climbs out of the photos folder, naming only the manifest's string", async () => {
    const folder = await validFolder();
    await writeInto(folder, "outside.jpg", SECRET);

    const reading = readPhotoBytes(folder, "../outside.jpg");

    await expect(reading).rejects.toThrow(
      "../outside.jpg: file: the photo is outside the photos folder",
    );
    await expect(reading).rejects.not.toThrow(SECRET);
    await expect(reading).rejects.not.toThrow(folder);
  });

  it("should refuse an absolute path", async () => {
    const folder = await validFolder();
    const elsewhere = await temporaryFolder();
    await writeInto(elsewhere, "x.jpg", SECRET);
    const absolute = join(elsewhere, "x.jpg");

    const reading = readPhotoBytes(folder, absolute);

    await expect(reading).rejects.toThrow(
      `${absolute}: file: the photo is outside the photos folder`,
    );
    await expect(reading).rejects.not.toThrow(SECRET);
  });

  it("should refuse a symlink inside photos that points outside it", async () => {
    const folder = await validFolder();
    const elsewhere = await temporaryFolder();
    await writeInto(elsewhere, "target.jpg", SECRET);
    await symlink(join(elsewhere, "target.jpg"), join(folder, "photos", "link.jpg"));

    const reading = readPhotoBytes(folder, "photos/link.jpg");

    await expect(reading).rejects.toThrow(
      "photos/link.jpg: file: the photo is outside the photos folder",
    );
    await expect(reading).rejects.not.toThrow(SECRET);
    await expect(reading).rejects.not.toThrow(elsewhere);
  });

  it("should say a photo is missing without printing any path of the folder", async () => {
    const folder = await validFolder();

    const reading = readPhotoBytes(folder, "photos/009.jpg");

    await expect(reading).rejects.toThrow("photos/009.jpg: file: the photo is missing");
    await expect(reading).rejects.not.toThrow(folder);
  });

  it("should say a photo is missing when there is no photos folder at all", async () => {
    const reading = readPhotoBytes(await temporaryFolder(), "001.jpg");

    await expect(reading).rejects.toThrow("001.jpg: file: the photo is missing");
  });
});

describe("writeReports", () => {
  it("should make the folder and write both files", async () => {
    const out = join(await temporaryFolder(), "deep", "reports");

    await writeReports(out, "name", "{}", "# report");

    expect(await readFile(join(out, "name.json"), "utf8")).toBe("{}");
    expect(await readFile(join(out, "name.md"), "utf8")).toBe("# report");
  });
});

describe("resolveFolder", () => {
  it("should add the part that does not exist yet to the real path of the part that does", async () => {
    const folder = await temporaryFolder();
    await mkdir(join(folder, "real"));
    await symlink(join(folder, "real"), join(folder, "alias"));
    await writeFile(join(folder, "real", "file.txt"), "x");

    const resolved = await resolveFolder(join(folder, "alias", "later", "deeper"));

    expect(resolved.endsWith(join("real", "later", "deeper"))).toBe(true);
  });

  it("should resolve a folder that exists", async () => {
    const folder = await temporaryFolder();

    expect((await resolveFolder(folder)).endsWith(folder.split("/").pop() ?? "")).toBe(true);
  });
});
