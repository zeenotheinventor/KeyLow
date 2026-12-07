import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import sharp from "sharp";

/** A solid-colour JPEG of the given size, made in the test so no real photo is ever needed. */
export const solidJpeg = (width: number, height: number): Promise<Uint8Array> =>
  sharp({ create: { width, height, channels: 3, background: "#808080" } })
    .jpeg()
    .toBuffer();

/** A solid-colour PNG, which is a picture but not a JPEG. */
export const solidPng = (width: number, height: number): Promise<Uint8Array> =>
  sharp({ create: { width, height, channels: 3, background: "#808080" } })
    .png()
    .toBuffer();

/** A new empty folder under the system temporary folder. */
export const temporaryFolder = (): Promise<string> => mkdtemp(join(tmpdir(), "photo-eval-test-"));

/** Writes a file inside the folder, making the folders on its way. */
export async function writeInto(folder: string, file: string, content: string | Uint8Array) {
  const path = join(folder, file);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, content);
}

/** A manifest with made-up foods that is valid once its photos exist. */
export const validManifest = {
  version: 1,
  photos: [
    {
      file: "photos/001.jpg",
      kind: "food",
      items: [
        { name: "Test rice", aliases: ["plain rice"], grams: 180, visible: true },
        { name: "Test oil", aliases: [], grams: 8, visible: false },
      ],
      notes: "",
    },
    { file: "photos/002.jpg", kind: "no_food", items: [], notes: "empty plate" },
  ],
};

/** A folder holding `validManifest` and its two photos. */
export async function validFolder(): Promise<string> {
  const folder = await temporaryFolder();
  await writeInto(folder, "manifest.json", JSON.stringify(validManifest));
  await writeInto(folder, "photos/001.jpg", await solidJpeg(64, 48));
  await writeInto(folder, "photos/002.jpg", await solidJpeg(64, 48));
  return folder;
}
