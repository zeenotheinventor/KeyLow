import { symlink } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  solidJpeg,
  solidPng,
  temporaryFolder,
  validFolder,
  validManifest,
  writeInto,
} from "./support.ts";
import { readManifest } from "../../src/photoEval/manifest.ts";

const rewrite = (folder: string, change: (manifest: typeof validManifest) => unknown) =>
  writeInto(folder, "manifest.json", JSON.stringify(change(structuredClone(validManifest))));

describe("readManifest", () => {
  it("should accept a valid manifest whose photos are JPEGs", async () => {
    const folder = await validFolder();

    const reading = await readManifest(folder);

    expect(reading.ok).toBe(true);
    expect(reading.ok && reading.manifest.photos.map(({ file }) => file)).toStrictEqual([
      "photos/001.jpg",
      "photos/002.jpg",
    ]);
  });

  it("should name the manifest when it is missing", async () => {
    const reading = await readManifest("/nonexistent-photo-eval-folder");

    expect(reading).toStrictEqual({ ok: false, errors: ["manifest.json: the file is missing"] });
  });

  it("should name the manifest when it is not JSON", async () => {
    const folder = await validFolder();
    await writeInto(folder, "manifest.json", "{ not json");

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({ ok: false, errors: ["manifest.json: not valid JSON"] });
  });

  it("should name the version when it is not 1", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({ ...manifest, version: 2 }));

    const reading = await readManifest(folder);

    expect(reading.ok).toBe(false);
    expect(!reading.ok && reading.errors.join("\n")).toContain("version");
  });

  it("should name the file and the field of a photo that is missing", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file: "photos/009.jpg" }],
    }));

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({
      ok: false,
      errors: ["photos/009.jpg: file: the photo is missing"],
    });
  });

  it("should name the file and the field of a PNG", async () => {
    const folder = await validFolder();
    await writeInto(folder, "photos/001.jpg", await solidPng(8, 8));

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({
      ok: false,
      errors: ["photos/001.jpg: file: the photo is not a JPEG"],
    });
  });

  it("should name the file and the field of a negative weight and never the food", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [
        {
          ...manifest.photos[0],
          items: [{ name: "Test rice", aliases: [], grams: -5, visible: true }],
        },
      ],
    }));

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({
      ok: false,
      errors: ["photos/001.jpg: items[0].grams: must be above 0"],
    });
  });

  it("should refuse a kind that is not one of the three", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], kind: "snack" }],
    }));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors).toStrictEqual([
      "photos/001.jpg: kind: must be food, no_food or unclear",
    ]);
  });

  it("should refuse a key nobody agreed to, so a typo is not silently dropped", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], alias: ["x"] }],
    }));

    const reading = await readManifest(folder);

    expect(reading.ok).toBe(false);
  });

  it("should name the position of a photo whose file is not a string", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({ ...manifest, photos: [{ kind: "food", items: [] }] }));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors[0]).toMatch(/^photos\[0\]: file: /);
  });

  it("should report every problem at once", async () => {
    const folder = await validFolder();
    await writeInto(folder, "photos/002.jpg", await solidPng(8, 8));
    await writeInto(folder, "photos/001.jpg", await solidJpeg(8, 8).then(() => "not a picture"));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors).toHaveLength(2);
  });

  it("should refuse a weight of 0 g, which is not above 0", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [
        {
          ...manifest.photos[0],
          items: [{ name: "Test rice", aliases: [], grams: 0, visible: true }],
        },
      ],
    }));

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({
      ok: false,
      errors: ["photos/001.jpg: items[0].grams: must be above 0"],
    });
  });

  it.each([
    "../outside.jpg",
    "photos/../outside.jpg",
    "a/b/c.jpg",
    "a\\b.jpg",
    "/etc/hosts",
    "..",
    "",
  ])(
    "should refuse the file name %j, which is not a plain name in the photos folder",
    async (file) => {
      const folder = await validFolder();
      await rewrite(folder, (manifest) => ({
        ...manifest,
        photos: [{ ...manifest.photos[0], file }],
      }));

      const reading = await readManifest(folder);

      expect(!reading.ok && reading.errors).toHaveLength(1);
      expect(!reading.ok && reading.errors[0]).toContain("file: must be a plain file name");
    },
  );

  // Each of these passes the rule on slashes, backslashes and `..`, so only the control-character rule refuses it.
  it.each([
    ["a NUL", "bad\u0000name.jpg"],
    ["a newline", "bad\nname.jpg"],
    ["a DEL", "bad\u007fname.jpg"],
    ["a C1 control (U+0085)", "bad\u0085name.jpg"],
  ])("should refuse a file name with %s, and not echo it", async (_name, file) => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file }],
    }));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors).toHaveLength(1);
    expect(!reading.ok && reading.errors[0]).toContain("file: must be a plain file name");
    expect(!reading.ok && reading.errors.join("")).not.toContain(file);
  });

  it("should accept a bare file name that is in the photos folder", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file: "001.jpg" }],
    }));

    expect((await readManifest(folder)).ok).toBe(true);
  });

  it("should say there is an unrecognised key and where, without echoing its name", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [
        {
          ...manifest.photos[0],
          secretFoodNameKey: 1,
          items: [{ name: "Test rice", aliases: [], grams: 5, visible: true, otherKeyText: 2 }],
        },
      ],
      topLevelKeyText: 3,
    }));

    const reading = await readManifest(folder);

    const errors = !reading.ok ? reading.errors.join("\n") : "";
    expect(errors).toContain("manifest.json: an unrecognised key");
    expect(errors).toContain("photos/001.jpg: an unrecognised key");
    expect(errors).toContain("photos/001.jpg: items[0]: an unrecognised key");
    expect(errors).not.toMatch(/secretFoodNameKey|otherKeyText|topLevelKeyText/);
  });

  it("should cap how much of a long file string it echoes", async () => {
    const folder = await validFolder();
    const long = "x".repeat(500);
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file: long, kind: "snack" }],
    }));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors.join("")).not.toContain("x".repeat(200));
  });

  it("should not print a path of the folder when a photo is missing", async () => {
    const folder = await validFolder();
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file: "photos/009.jpg" }],
    }));

    const reading = await readManifest(folder);

    expect(!reading.ok && reading.errors.join("")).not.toContain(folder);
  });

  it("should refuse a photo that is a link to a file outside the photos folder", async () => {
    const folder = await validFolder();
    const elsewhere = await temporaryFolder();
    await writeInto(elsewhere, "real.jpg", await solidJpeg(8, 8));
    await symlink(join(elsewhere, "real.jpg"), join(folder, "photos", "link.jpg"));
    await rewrite(folder, (manifest) => ({
      ...manifest,
      photos: [{ ...manifest.photos[0], file: "photos/link.jpg" }],
    }));

    const reading = await readManifest(folder);

    expect(reading).toStrictEqual({
      ok: false,
      errors: ["photos/link.jpg: file: the photo is outside the photos folder"],
    });
  });
});
