import { readJpeg, readJpegOrientation } from "@keylow/core";

/** What the encoder gives back: a short synthetic string, not a picture. */
export const turnedBase64 = "dHVybmVkIHN5bnRoZXRpYyBwaG90bw==";

const SWAPS_WIDTH_AND_HEIGHT = [5, 6, 7, 8];

/** What the fake Skia was asked, and what it does. A test sets these, and `resetPhotoSkia` puts them back. */
export const photoSkia = {
  /** A decoder that applies the Exif tag by itself, as some Skia builds may. The code must not depend on it. */
  decoderHonoursOrientation: false,
  decodeGivesNothing: false,
  /** A decoder that reports a size of its own, whatever the bytes say. */
  decodedSizeOverride: undefined as { width: number; height: number } | undefined,
  surfaceCannotBeMade: false,
  encodeGivesNothing: false,
  /** Every dispose is counted and then throws, as a native object that cannot be released might. */
  disposeThrows: false,
  /** Set to make the call throw, by name. */
  throwsAt: undefined as
    "dataFromBytes" | "decode" | "makeSurface" | "drawImage" | "snapshot" | "encode" | undefined,
  /** What the encoder gives back. */
  encoded: turnedBase64,
  /** Runs when the decoder is given its bytes, so a test can look at the screen while the turn runs. */
  onDecode: undefined as (() => void) | undefined,
  /** The bytes each decode was given. */
  decodedBytes: [] as Uint8Array[],
  surfaceSizes: [] as { width: number; height: number }[],
  /** One entry per drawing step, in order, so a test can see the turn is concatenated once and then drawn once. */
  canvasCalls: [] as string[],
  concatenated: [] as unknown[],
  /** The filter and mipmap mode each image draw was asked for. */
  drawModes: [] as { filter: number; mipmap: number }[],
  encodeCalls: [] as { format: number; quality: number }[],
  disposed: { data: 0, image: 0, surface: 0, snapshot: 0 },
};

export function resetPhotoSkia(): void {
  photoSkia.decoderHonoursOrientation = false;
  photoSkia.decodeGivesNothing = false;
  photoSkia.decodedSizeOverride = undefined;
  photoSkia.surfaceCannotBeMade = false;
  photoSkia.encodeGivesNothing = false;
  photoSkia.disposeThrows = false;
  photoSkia.throwsAt = undefined;
  photoSkia.encoded = turnedBase64;
  photoSkia.onDecode = undefined;
  photoSkia.decodedBytes = [];
  photoSkia.surfaceSizes = [];
  photoSkia.canvasCalls = [];
  photoSkia.concatenated = [];
  photoSkia.drawModes = [];
  photoSkia.encodeCalls = [];
  photoSkia.disposed = { data: 0, image: 0, surface: 0, snapshot: 0 };
}

function failToDispose(): void {
  if (photoSkia.disposeThrows) {
    throw new Error("The fake Skia was told to fail a dispose");
  }
}

function failAt(step: NonNullable<typeof photoSkia.throwsAt>): void {
  if (photoSkia.throwsAt === step) {
    throw new Error(`The fake Skia was told to fail at ${step}`);
  }
}

function decodedSize(bytes: Uint8Array): { width: number; height: number } {
  if (photoSkia.decodedSizeOverride !== undefined) {
    return photoSkia.decodedSizeOverride;
  }
  const reading = readJpeg(bytes);
  const size = reading.ok ? reading : { width: 0, height: 0 };
  const orientation = readJpegOrientation(bytes) ?? 1;

  return photoSkia.decoderHonoursOrientation && SWAPS_WIDTH_AND_HEIGHT.includes(orientation)
    ? { width: size.height, height: size.width }
    : size;
}

// The parts of Skia the turn calls, with the same shapes and the same null and throw behaviour.
const skiaFake = {
  Data: {
    fromBytes: (bytes: Uint8Array) => {
      failAt("dataFromBytes");
      return {
        bytes,
        dispose: () => {
          photoSkia.disposed.data += 1;
          failToDispose();
        },
      };
    },
  },
  Image: {
    MakeImageFromEncoded: (data: { bytes: Uint8Array }) => {
      photoSkia.decodedBytes.push(data.bytes);
      photoSkia.onDecode?.();
      failAt("decode");
      if (photoSkia.decodeGivesNothing) {
        return null;
      }
      const { width, height } = decodedSize(data.bytes);
      return {
        width: () => width,
        height: () => height,
        dispose: () => {
          photoSkia.disposed.image += 1;
          failToDispose();
        },
      };
    },
  },
  Surface: {
    Make: (width: number, height: number) => {
      failAt("makeSurface");
      if (photoSkia.surfaceCannotBeMade) {
        return null;
      }
      photoSkia.surfaceSizes.push({ width, height });
      return {
        getCanvas: () => ({
          concat: (matrix: unknown) => {
            photoSkia.canvasCalls.push("concat");
            photoSkia.concatenated.push(matrix);
          },
          // The only image draw the fake offers, so a plain `drawImage` (nearest neighbour) fails a test.
          drawImageOptions: (
            _image: unknown,
            _left: number,
            _top: number,
            filter: number,
            mipmap: number,
          ) => {
            failAt("drawImage");
            photoSkia.canvasCalls.push("drawImageOptions");
            photoSkia.drawModes.push({ filter, mipmap });
          },
        }),
        makeImageSnapshot: () => {
          failAt("snapshot");
          return {
            encodeToBase64: (format: number, quality: number) => {
              failAt("encode");
              photoSkia.encodeCalls.push({ format, quality });
              return photoSkia.encodeGivesNothing ? null : photoSkia.encoded;
            },
            dispose: () => {
              photoSkia.disposed.snapshot += 1;
              failToDispose();
            },
          };
        },
        dispose: () => {
          photoSkia.disposed.surface += 1;
          failToDispose();
        },
      };
    },
  },
};

// Every other Skia export, the components the kit draws with, still renders nothing, as in `skiaMock.ts`.
const renderNothing = () => null;
const exported: Record<string, unknown> = {
  __esModule: true,
  Skia: skiaFake,
  ImageFormat: { JPEG: 3 },
  FilterMode: { Nearest: 0, Linear: 1 },
  MipmapMode: { None: 0, Nearest: 1, Linear: 2 },
};

export const mockPhotoSkia = new Proxy(exported, {
  get: (target, name: string) => (name in target ? target[name] : renderNothing),
});
