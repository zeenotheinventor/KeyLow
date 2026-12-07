import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

// Every file the photo eval reads or writes goes through this module, so a test can pin that nothing else
// touches the disk. Each error names the manifest's own `file` string and never a path of the folder or a byte
// of a file, so a failure can be pasted into a ticket.

const MANIFEST_FILE = "manifest.json";
const PHOTOS_FOLDER = "photos";

/** The text of `manifest.json` in the folder. Rejects when it cannot be read. */
export const readManifestText = (folder: string): Promise<string> =>
  readFile(join(folder, MANIFEST_FILE), "utf8");

const insideOf = (parent: string, child: string): boolean => {
  const path = relative(parent, child);

  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
};

const LONGEST_FILE_STRING = 80;

/** The manifest's `file` string as an error may show it: cut at 80 characters, so manifest text is not echoed whole. */
export const cappedFileString = (file: string): string =>
  file.length > LONGEST_FILE_STRING ? `${file.slice(0, LONGEST_FILE_STRING)}...` : file;

/** A photo that cannot be read: missing, or outside the photos folder. Its message holds only the capped file string. */
export class PhotoFileError extends Error {
  constructor(file: string, problem: string) {
    super(`${cappedFileString(file)}: file: ${problem}`);
    this.name = "PhotoFileError";
  }
}

const outsideError = (file: string): Error =>
  new PhotoFileError(file, "the photo is outside the photos folder");
const missingError = (file: string): Error => new PhotoFileError(file, "the photo is missing");

/**
 * The bytes of a photo, named as the manifest names it (`photos/001.jpg` or `001.jpg`). The real path of the
 * file, with every link followed, must be inside `<folder>/photos`, so a name that climbs out, an absolute
 * path or a link that points elsewhere is refused.
 */
export async function readPhotoBytes(folder: string, file: string): Promise<Uint8Array> {
  if (isAbsolute(file) || file.split(/[\\/]/).includes("..")) {
    throw outsideError(file);
  }
  const named = file.startsWith(`${PHOTOS_FOLDER}/`) ? file : join(PHOTOS_FOLDER, file);

  let photosFolder: string;
  let photoPath: string;
  try {
    photosFolder = await realpath(join(folder, PHOTOS_FOLDER));
    photoPath = await realpath(resolve(folder, named));
  } catch {
    throw missingError(file);
  }
  if (!insideOf(photosFolder, photoPath)) {
    throw outsideError(file);
  }

  try {
    return new Uint8Array(await readFile(photoPath));
  } catch {
    throw missingError(file);
  }
}

/** Makes the folder if it is not there and writes the JSON and the Markdown report into it. */
export async function writeReports(
  out: string,
  name: string,
  json: string,
  markdown: string,
): Promise<void> {
  await mkdir(out, { recursive: true });
  await writeFile(join(out, `${name}.json`), json);
  await writeFile(join(out, `${name}.md`), markdown);
}

/**
 * The real path of a folder that may not exist yet: the part that exists with its links followed, then the
 * rest as written. It makes nothing.
 */
export async function resolveFolder(path: string): Promise<string> {
  const absolute = resolve(path);
  try {
    return await realpath(absolute);
  } catch {
    const parent = dirname(absolute);
    if (parent === absolute) {
      return absolute;
    }

    return join(await resolveFolder(parent), relative(parent, absolute));
  }
}

/**
 * Whether the folder, or any folder above it, holds a `.git` entry (a folder, or a file as in a worktree), which
 * makes it part of a repository. The folder need not exist yet.
 */
export async function isInsideGitRepository(folder: string): Promise<boolean> {
  let current = await resolveFolder(folder);
  for (;;) {
    const hasGit = await lstat(join(current, ".git")).then(
      () => true,
      () => false,
    );
    if (hasGit) {
      return true;
    }
    const parent = dirname(current);
    if (parent === current) {
      return false;
    }
    current = parent;
  }
}
