import { readJpeg } from "@keylow/core";
import { z } from "zod";

import { cappedFileString, readManifestText, readPhotoBytes } from "./photoFiles.ts";

// The manifest of the photo eval set (KEY-1167). The set lives outside the repository. Every message here
// names a photo file and a field and never a value, so a failure can be pasted into a ticket. The manifest is
// read only through photoFiles.ts, which keeps every photo inside the photos folder.

const PLAIN_FILE_NAME_MESSAGE = "must be a plain file name in the photos folder";

// Control characters (C0, DEL and C1), so a NUL or a newline never reaches an error line.
const hasControlCharacter = (text: string): boolean => /\p{Cc}/u.test(text);

// A bare name or `photos/<name>`: no other folder, no backslash, no `..` and no control character.
const isPlainFileName = (file: string): boolean =>
  /^(?:photos\/)?[^/\\]+$/.test(file) &&
  !file.includes("..") &&
  !file.endsWith("/.") &&
  !hasControlCharacter(file);

const itemSchema = z.strictObject({
  name: z.string().min(1),
  aliases: z.array(z.string()),
  grams: z.number().positive({ error: "must be above 0" }),
  visible: z.boolean(),
});

const photoSchema = z.strictObject({
  file: z.string().refine(isPlainFileName, { error: PLAIN_FILE_NAME_MESSAGE }),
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

  // A name with a control character is named by its position, so the control character never reaches an error line.
  if (typeof file !== "string" || file === "" || hasControlCharacter(file)) {
    return `photos[${index}]`;
  }

  return cappedFileString(file);
}

// A zod message for an unknown key names the key, which is manifest text, so it says only that there is one and where.
function schemaErrorsOf(raw: unknown, error: z.ZodError): string[] {
  return error.issues.map(({ code, path, message }) => {
    const [first, index, ...rest] = path;
    const isPhoto = first === "photos" && typeof index === "number";
    const label = isPhoto ? photoLabelOf(raw, index) : MANIFEST_FILE;
    const field = fieldOf(isPhoto ? rest : path);
    if (code === "unrecognized_keys") {
      return field === ""
        ? `${label}: an unrecognised key`
        : `${label}: ${field}: an unrecognised key`;
    }

    return `${label}: ${field}: ${message}`;
  });
}

async function fileErrorOf(folder: string, { file }: ManifestPhoto): Promise<string | undefined> {
  let bytes: Uint8Array;
  try {
    bytes = await readPhotoBytes(folder, file);
  } catch (error) {
    return error instanceof Error ? error.message : `${file}: file: the photo cannot be read`;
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
    text = await readManifestText(folder);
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
