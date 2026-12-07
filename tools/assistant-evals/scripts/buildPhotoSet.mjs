// Builds the public photo eval set (KEY-1186) into a folder outside any git repository.
//
//   node tools/assistant-evals/scripts/buildPhotoSet.mjs --out <folder> [--sidecar <file>]
//
// For every photo of photoSet/manifest.json it downloads the overhead rgb.png of the dish named in the
// entry's notes from the public Nutrition5k bucket, refuses a file whose SHA-256 differs from the sidecar,
// and writes photos/NNN.jpg at 1280 x 960. A photo of kind "unclear" is blurred until no food can be named.
// The manifest is copied beside the photos, so the folder is what `check:photos --dir` reads.
//
// Why a plain .mjs file here: it sits outside the package's tsconfig, so a .ts file would fail the typed
// lint, and it needs no build step. It does not live under src or fixtures, so the source scan that allows
// file access in one file stays as it is. It uses sharp, which the package already has for the harness.
//
// The photos are CC BY 4.0 (see photoSet/README.md). Downloads are held in memory and checked before any
// byte is decoded. Nothing is written inside a git repository, and a failure names the dish and the photo
// file and never a folder or a byte.
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

import sharp from "sharp";

const PHOTO_SET_FOLDER = join(import.meta.dirname, "..", "photoSet");
const BUCKET_URL =
  "https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead";

// The size and the quality of the local set (sips -z 960 1280, formatOptions 85).
const WIDTH = 1280;
const HEIGHT = 960;
const JPEG_QUALITY = 85;
// The unclear photos were shrunk to 24 x 18 and enlarged again, which leaves colour and no shape.
const BLUR_WIDTH = 24;
const BLUR_HEIGHT = 18;

const DOWNLOAD_ATTEMPTS = 3;
const DOWNLOAD_TIMEOUT_MILLISECONDS = 60_000;
const LARGEST_DOWNLOAD_BYTES = 10_000_000;

class BuildError extends Error {}

// The only file name a photo may have. Checked before any download or write, so a manifest entry cannot
// climb out of the photos folder.
const PHOTO_FILE_PATTERN = /^photos\/\d{3}\.jpg$/;
const DISH_TOKEN_PATTERN = /(?<![\w])dish_\d+(?![\w])/g;

function dishOf(photo) {
  const dishes = typeof photo.notes === "string" ? photo.notes.match(DISH_TOKEN_PATTERN) : null;
  if (dishes?.length !== 1) {
    throw new BuildError(`${photo.file}: the notes must name exactly one source dish`);
  }
  return dishes[0];
}

// Every entry is checked before the first download: a strict file name, no repeated name, and a target
// that resolves directly under <out>/photos. Failures name the entry and never a folder.
function checkPhotoFiles(photos, outFolder) {
  const seen = new Set();
  photos.forEach((photo, index) => {
    const entry = `photos[${index}]`;
    if (typeof photo.file !== "string" || !PHOTO_FILE_PATTERN.test(photo.file)) {
      throw new BuildError(`${entry}: the file must be photos/ and three digits and .jpg`);
    }
    if (seen.has(photo.file)) {
      throw new BuildError(`${entry}: the file ${photo.file} is listed twice`);
    }
    seen.add(photo.file);
    const target = resolve(outFolder, photo.file);
    if (dirname(target) !== join(outFolder, "photos")) {
      throw new BuildError(`${entry}: the file would be written outside the photos folder`);
    }
  });
}

async function isInsideGitRepository(folder) {
  let current = folder;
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

// The real path of a folder that may not exist yet: the part that exists, links followed, then the rest.
async function resolveFolder(path) {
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

async function download(dish) {
  const url = `${BUCKET_URL}/${dish}/rgb.png`;
  let problem = "";
  for (let attempt = 1; attempt <= DOWNLOAD_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MILLISECONDS),
      });
      if (response.status === 404) {
        throw new BuildError(`${dish}: the source file is missing from the bucket (HTTP 404)`);
      }
      if (!response.ok) {
        problem = `HTTP ${response.status}`;
      } else {
        const declared = Number(response.headers.get("content-length"));
        if (declared > LARGEST_DOWNLOAD_BYTES) {
          throw new BuildError(`${dish}: the source file is larger than expected`);
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length > LARGEST_DOWNLOAD_BYTES) {
          throw new BuildError(`${dish}: the source file is larger than expected`);
        }
        return bytes;
      }
    } catch (error) {
      if (error instanceof BuildError) {
        throw error;
      }
      problem = "no answer";
    }
    if (attempt < DOWNLOAD_ATTEMPTS) {
      await new Promise((done) => setTimeout(done, attempt * 2000));
    }
  }
  throw new BuildError(`${dish}: the source file could not be downloaded (${problem})`);
}

async function toJpeg(source, blur) {
  let image = sharp(source);
  if (blur) {
    const small = await image.resize(BLUR_WIDTH, BLUR_HEIGHT, { fit: "fill" }).png().toBuffer();
    image = sharp(small).resize(WIDTH, HEIGHT, { fit: "fill", kernel: "linear" });
  } else {
    image = image.resize(WIDTH, HEIGHT, { fit: "fill" });
  }
  return image.jpeg({ quality: JPEG_QUALITY }).toBuffer();
}

async function readJson(file, what) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    throw new BuildError(`${what} could not be read as JSON`);
  }
}

async function build(out, sidecarFile) {
  const manifestFile = join(PHOTO_SET_FOLDER, "manifest.json");
  const manifest = await readJson(manifestFile, "photoSet/manifest.json");
  const sidecar = await readJson(sidecarFile, "the SHA-256 sidecar");

  const outFolder = await resolveFolder(out);
  if (await isInsideGitRepository(outFolder)) {
    throw new BuildError("--out must be outside any git repository");
  }

  checkPhotoFiles(manifest.photos, outFolder);
  // Every dish is checked against the sidecar before the first download, so a gap fails at once.
  const sources = manifest.photos.map((photo) => {
    const dish = dishOf(photo);
    if (typeof sidecar[dish] !== "string") {
      throw new BuildError(`${dish}: the sidecar holds no SHA-256 for it`);
    }
    return { photo, dish, expected: sidecar[dish] };
  });

  try {
    await mkdir(join(outFolder, "photos"), { recursive: true });
  } catch {
    throw new BuildError("the output folder could not be made");
  }
  for (const { photo, dish, expected } of sources) {
    const bytes = await download(dish);
    const actual = createHash("sha256").update(bytes).digest("hex");
    if (actual !== expected) {
      throw new BuildError(
        `${dish}: the source file changed, its SHA-256 differs from the sidecar (photo ${photo.file})`,
      );
    }
    const jpeg = await toJpeg(bytes, photo.kind === "unclear");
    try {
      await writeFile(join(outFolder, photo.file), jpeg);
    } catch {
      throw new BuildError(`${photo.file}: the photo could not be written`);
    }
  }
  try {
    await writeFile(join(outFolder, "manifest.json"), await readFile(manifestFile));
  } catch {
    throw new BuildError("manifest.json could not be written");
  }

  return manifest.photos.length;
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: { out: { type: "string" }, sidecar: { type: "string" } },
    allowPositionals: false,
  });
  if (values.out === undefined) {
    throw new BuildError("Usage: buildPhotoSet.mjs --out <folder> [--sidecar <file>]");
  }
  const count = await build(
    values.out,
    values.sidecar ?? join(PHOTO_SET_FOLDER, "sources.sha256.json"),
  );
  console.log(`Built ${count} photos.`);
}

try {
  await main();
} catch (error) {
  console.error(
    `Photo set build failed: ${error instanceof Error ? error.message : "unknown error"}`,
  );
  process.exitCode = 1;
}
