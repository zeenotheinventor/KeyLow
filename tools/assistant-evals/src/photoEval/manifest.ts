import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readJpeg } from "@keylow/core";
import { z } from "zod";

// The manifest of the photo eval set (KEY-1167). The set lives outside the repository. Every message here
// names a photo file and a field and never a value, so a failure can be pasted into a ticket.

const itemSchema = z.strictObject({
  name: z.string().min(1),
  aliases: z.array(z.string()),
  grams: z.number().positive({ error: "must be above 0" }),
  visible: z.boolean(),
});

const photoSchema = z.strictObject({
  file: z.string().min(1),
  kind: z.enum(["food", "no_food", "unclear"], { error: "must be food, no_food or unclear" }),
  items: z.array(itemSchema),
  notes: z.string().optional(),
});

const manifestSchema = z.strictObject({
  version: z.literal(1, { error: "must be 1" }),
  photos: z.array(photoSchema),
});

export type ManifestItem = z.infer<typeof itemSchema>;
export type ManifestPhoto = z.infer<typeof photoSchema>;
export type ManifestKind = ManifestPhoto["kind"];
export type Manifest = z.infer<typeof manifestSchema>;

export type ManifestReading = { ok: true; manifest: Manifest } | { ok: false; errors: string[] };

const MANIFEST_FILE = "manifest.json";

const fieldOf = (path: readonly PropertyKey[]): string =>
  path.reduce<string>(
    (text, segment) =>
      typeof segment === "number"
        ? `${text}[${segment}]`
        : `${text}${text === "" ? "" : "."}${String(segment)}`,
    "",
  );

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// The photo's file name when the raw data has one, or its position, so the message points at the photo.
function photoLabelOf(raw: unknown, index: number): string {
  const photos = isRecord(raw) ? raw["photos"] : undefined;
  const photo: unknown = Array.isArray(photos) ? photos[index] : undefined;
  const file = isRecord(photo) ? photo["file"] : undefined;

  return typeof file === "string" && file !== "" ? file : `photos[${index}]`;
}

function schemaErrorsOf(raw: unknown, error: z.ZodError): string[] {
  return error.issues.map(({ path, message }) => {
    const [first, index, ...rest] = path;
    if (first === "photos" && typeof index === "number") {
      return `${photoLabelOf(raw, index)}: ${fieldOf(rest)}: ${message}`;
    }
    return `${MANIFEST_FILE}: ${fieldOf(path)}: ${message}`;
  });
}

async function fileErrorOf(folder: string, { file }: ManifestPhoto): Promise<string | undefined> {
  let bytes: Uint8Array;
  try {
    bytes = await readFile(join(folder, file));
  } catch {
    return `${file}: file: the photo is missing`;
  }

  return readJpeg(bytes).ok ? undefined : `${file}: file: the photo is not a JPEG`;
}

/**
 * Reads `manifest.json` from the folder and checks it: the shape, version 1, positive grams, one of three
 * kinds, and every photo file present and a JPEG by core's reader. It returns every problem it finds, each
 * naming a photo file and a field and never a food name.
 */
export async function readManifest(folder: string): Promise<ManifestReading> {
  let text: string;
  try {
    text = await readFile(join(folder, MANIFEST_FILE), "utf8");
  } catch {
    return { ok: false, errors: [`${MANIFEST_FILE}: the file is missing`] };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: [`${MANIFEST_FILE}: not valid JSON`] };
  }

  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, errors: schemaErrorsOf(raw, parsed.error) };
  }

  const fileErrors: string[] = [];
  for (const photo of parsed.data.photos) {
    const fileError = await fileErrorOf(folder, photo);
    if (fileError !== undefined) {
      fileErrors.push(fileError);
    }
  }

  return fileErrors.length > 0
    ? { ok: false, errors: fileErrors }
    : { ok: true, manifest: parsed.data };
}
