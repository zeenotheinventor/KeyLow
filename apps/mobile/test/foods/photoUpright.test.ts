import {
  PHOTO_JPEG_QUALITY,
  PHOTO_MAX_BASE64_CHARACTERS,
  base64ToBytes,
  readJpegOrientation,
  stripJpegMetadata,
} from "@keylow/core";
import { FilterMode, MipmapMode } from "@shopify/react-native-skia";

import { fakeBase64 } from "./support/photoCameraMock";
import { photoSkia, resetPhotoSkia, turnedBase64 } from "./support/photoSkiaFake";
import { jpegBase64 } from "./support/uprightFixtures";
import { makePhotoUpright } from "../../components/PhotoCapture/photoUpright";

jest.mock(
  "@shopify/react-native-skia",
  () => jest.requireActual<{ mockPhotoSkia: unknown }>("./support/photoSkiaFake").mockPhotoSkia,
);

// An iPhone held upright: the sensor's 40 x 30 landscape pixels and Orientation 6 (turn a quarter clockwise).
const sidewaysPhoto = jpegBase64({ width: 40, height: 30, orientation: 6 });

const SKIA_JPEG_FORMAT = 3;
// Skia's encoder takes a whole number from 0 to 100, and the contract's quality is a fraction.
const SKIA_QUALITY = Math.round(PHOTO_JPEG_QUALITY * 100);

const wasNothingDecoded = () => photoSkia.decodedBytes.length === 0;

describe("makePhotoUpright", () => {
  beforeEach(() => {
    resetPhotoSkia();
  });

  describe("a photo with an Orientation to turn", () => {
    it("should give back the JPEG the encoder made, turned to 30 x 40", async () => {
      const upright = await makePhotoUpright(sidewaysPhoto);

      expect(upright).toBe(turnedBase64);
      expect(photoSkia.surfaceSizes).toEqual([{ width: 30, height: 40 }]);
    });

    it("should concatenate the turn from core once and draw the photo once", async () => {
      await makePhotoUpright(sidewaysPhoto);

      expect(photoSkia.canvasCalls).toEqual(["concat", "drawImageOptions"]);
      expect(photoSkia.concatenated).toEqual([[0, -1, 30, 1, 0, 0, 0, 0, 1]]);
    });

    it("should draw with linear filtering and linear mipmaps, so a large shrink averages pixels", async () => {
      await makePhotoUpright(sidewaysPhoto);

      expect(photoSkia.drawModes).toEqual([
        { filter: FilterMode.Linear, mipmap: MipmapMode.Linear },
      ]);
    });

    it("should hand the decoder bytes with no Orientation tag and no Exif at all", async () => {
      await makePhotoUpright(sidewaysPhoto);

      const [decoded] = photoSkia.decodedBytes;
      expect(photoSkia.decodedBytes).toHaveLength(1);
      expect(readJpegOrientation(base64ToBytes(sidewaysPhoto) ?? new Uint8Array())).toBe(6);
      expect(readJpegOrientation(decoded ?? new Uint8Array())).toBeNull();
      expect(decoded).toEqual(stripJpegMetadata(base64ToBytes(sidewaysPhoto) ?? new Uint8Array()));
    });

    it("should turn once whether or not the decoder honours the tag by itself", async () => {
      photoSkia.decoderHonoursOrientation = true;

      const upright = await makePhotoUpright(sidewaysPhoto);

      expect(upright).toBe(turnedBase64);
      expect(photoSkia.surfaceSizes).toEqual([{ width: 30, height: 40 }]);
      expect(photoSkia.canvasCalls).toEqual(["concat", "drawImageOptions"]);
    });

    it("should encode a JPEG at the contract's quality", async () => {
      await makePhotoUpright(sidewaysPhoto);

      expect(photoSkia.encodeCalls).toEqual([{ format: SKIA_JPEG_FORMAT, quality: SKIA_QUALITY }]);
      expect(SKIA_QUALITY).toBe(70);
    });

    it("should dispose of the data, the image, the surface and the snapshot", async () => {
      await makePhotoUpright(sidewaysPhoto);

      expect(photoSkia.disposed).toEqual({ data: 1, image: 1, surface: 1, snapshot: 1 });
    });

    it("should hand back a turned photo longer than the server accepts, for the api client to judge", async () => {
      const oversize = "A".repeat(PHOTO_MAX_BASE64_CHARACTERS + 4);
      photoSkia.encoded = oversize;

      expect(await makePhotoUpright(sidewaysPhoto)).toBe(oversize);
    });
  });

  describe("a photo bigger than the size to send", () => {
    // A phone camera's own 12 megapixels, with and without a sideways Orientation.
    const bigPhoto = jpegBase64({ width: 4_032, height: 3_024 });
    const bigSidewaysPhoto = jpegBase64({ width: 4_032, height: 3_024, orientation: 6 });

    it("should draw one with no Orientation at 1,280 x 960, in one draw and one encode", async () => {
      const sent = await makePhotoUpright(bigPhoto);

      expect(sent).toBe(turnedBase64);
      expect(photoSkia.surfaceSizes).toEqual([{ width: 1_280, height: 960 }]);
      expect(photoSkia.canvasCalls).toEqual(["concat", "drawImageOptions"]);
      expect(photoSkia.concatenated).toEqual([[1_280 / 4_032, 0, 0, 0, 960 / 3_024, 0, 0, 0, 1]]);
      expect(photoSkia.encodeCalls).toEqual([{ format: SKIA_JPEG_FORMAT, quality: SKIA_QUALITY }]);
    });

    it("should turn and shrink one with Orientation 6 to 960 x 1,280 in one draw and one encode", async () => {
      const sent = await makePhotoUpright(bigSidewaysPhoto);

      expect(sent).toBe(turnedBase64);
      expect(photoSkia.surfaceSizes).toEqual([{ width: 960, height: 1_280 }]);
      expect(photoSkia.canvasCalls).toEqual(["concat", "drawImageOptions"]);
      expect(photoSkia.encodeCalls).toHaveLength(1);
    });

    it("should hand the decoder bytes with no Exif, so a decoder that honours the tag cannot turn it twice", async () => {
      await makePhotoUpright(bigSidewaysPhoto);

      const [decoded] = photoSkia.decodedBytes;
      expect(photoSkia.decodedBytes).toHaveLength(1);
      expect(readJpegOrientation(decoded ?? new Uint8Array())).toBeNull();
    });

    it("should dispose of everything it made", async () => {
      await makePhotoUpright(bigPhoto);

      expect(photoSkia.disposed).toEqual({ data: 1, image: 1, surface: 1, snapshot: 1 });
    });

    it("should shrink one whose Orientation is 1, and one whose Orientation is outside 1 to 8", async () => {
      await makePhotoUpright(jpegBase64({ width: 4_032, height: 3_024, orientation: 1 }));
      await makePhotoUpright(jpegBase64({ width: 4_032, height: 3_024, orientation: 9 }));

      expect(photoSkia.surfaceSizes).toEqual([
        { width: 1_280, height: 960 },
        { width: 1_280, height: 960 },
      ]);
    });

    it("should send a photo exactly at the long edge target as it came, and never touch Skia", async () => {
      const atTarget = jpegBase64({ width: 1_280, height: 720 });

      expect(await makePhotoUpright(atTarget)).toBe(atTarget);
      expect(wasNothingDecoded()).toBe(true);
      expect(photoSkia.surfaceSizes).toEqual([]);
    });

    it("should give nothing when the decoder reports another size than the camera's", async () => {
      photoSkia.decodedSizeOverride = { width: 3_024, height: 4_032 };

      expect(await makePhotoUpright(bigPhoto)).toBeUndefined();
    });

    it.each([
      [
        "the metadata cannot be stripped",
        () => undefined,
        jpegBase64({ width: 4_032, height: 3_024, withoutScan: true }),
      ],
      [
        "the decoder gives nothing",
        () => {
          photoSkia.decodeGivesNothing = true;
        },
        bigPhoto,
      ],
      [
        "the surface cannot be made",
        () => {
          photoSkia.surfaceCannotBeMade = true;
        },
        bigPhoto,
      ],
      [
        "drawing throws",
        () => {
          photoSkia.throwsAt = "drawImage";
        },
        bigPhoto,
      ],
      [
        "the encoder gives nothing",
        () => {
          photoSkia.encodeGivesNothing = true;
        },
        bigPhoto,
      ],
      [
        "encoding throws",
        () => {
          photoSkia.throwsAt = "encode";
        },
        bigPhoto,
      ],
    ])(
      "should give nothing, never the oversized photo, when %s",
      async (_name, breakIt, base64) => {
        breakIt();

        expect(await makePhotoUpright(base64)).toBeUndefined();
      },
    );

    it("should give nothing, and never call Skia, when cancelled during the wait", async () => {
      const controller = new AbortController();

      const pending = makePhotoUpright(bigPhoto, controller.signal);
      controller.abort();

      expect(await pending).toBeUndefined();
      expect(photoSkia.decodedBytes).toEqual([]);
    });
  });

  describe("a dispose that throws", () => {
    it("should still send a good turned photo, and try to dispose of every object", async () => {
      photoSkia.disposeThrows = true;

      const upright = await makePhotoUpright(sidewaysPhoto);

      expect(upright).toBe(turnedBase64);
      expect(photoSkia.disposed).toEqual({ data: 1, image: 1, surface: 1, snapshot: 1 });
    });

    it("should not reject when the turn also failed", async () => {
      photoSkia.disposeThrows = true;
      photoSkia.decodeGivesNothing = true;

      await expect(makePhotoUpright(sidewaysPhoto)).resolves.toBeUndefined();
    });
  });

  describe("a photo cancelled while the board paints", () => {
    it("should give nothing, and never call Skia, when the signal is already aborted", async () => {
      const controller = new AbortController();
      controller.abort();

      const upright = await makePhotoUpright(sidewaysPhoto, controller.signal);

      expect(upright).toBeUndefined();
      expect(photoSkia.decodedBytes).toEqual([]);
      expect(photoSkia.surfaceSizes).toEqual([]);
    });

    it("should give nothing when the signal is aborted during the wait", async () => {
      const controller = new AbortController();

      const pending = makePhotoUpright(sidewaysPhoto, controller.signal);
      controller.abort();

      expect(await pending).toBeUndefined();
      expect(photoSkia.decodedBytes).toEqual([]);
    });
  });

  describe("a photo that is passed through", () => {
    it.each([
      ["has no Exif", jpegBase64({ width: 40, height: 30 })],
      ["has Orientation 1", jpegBase64({ width: 40, height: 30, orientation: 1 })],
      [
        "has an Orientation that is not 1 to 8",
        jpegBase64({ width: 40, height: 30, orientation: 9 }),
      ],
      ["is not a JPEG at all", fakeBase64],
      ["is not base64", "not base64 at all!"],
      ["is empty", ""],
    ])(
      "should give back the same string, and never touch Skia, for a photo that %s",
      async (_name, base64) => {
        const upright = await makePhotoUpright(base64);

        expect(upright).toBe(base64);
        expect(wasNothingDecoded()).toBe(true);
        expect(photoSkia.surfaceSizes).toEqual([]);
        expect(photoSkia.disposed).toEqual({ data: 0, image: 0, surface: 0, snapshot: 0 });
      },
    );
  });

  describe("a turn that fails", () => {
    const withoutScan = jpegBase64({ width: 40, height: 30, orientation: 6, withoutScan: true });
    it.each([
      ["the metadata cannot be stripped", () => undefined, withoutScan],
      [
        "the decoder gives nothing",
        () => {
          photoSkia.decodeGivesNothing = true;
        },
        sidewaysPhoto,
      ],
      [
        "the surface cannot be made",
        () => {
          photoSkia.surfaceCannotBeMade = true;
        },
        sidewaysPhoto,
      ],
      [
        "the encoder gives nothing",
        () => {
          photoSkia.encodeGivesNothing = true;
        },
        sidewaysPhoto,
      ],
      [
        "the encoder gives an empty string",
        () => {
          photoSkia.encoded = "";
        },
        sidewaysPhoto,
      ],
      [
        "the decoder reports a size other than the camera's",
        () => {
          photoSkia.decodedSizeOverride = { width: 30, height: 40 };
        },
        sidewaysPhoto,
      ],
      [
        "making the data throws",
        () => {
          photoSkia.throwsAt = "dataFromBytes";
        },
        sidewaysPhoto,
      ],
      [
        "decoding throws",
        () => {
          photoSkia.throwsAt = "decode";
        },
        sidewaysPhoto,
      ],
      [
        "making the surface throws",
        () => {
          photoSkia.throwsAt = "makeSurface";
        },
        sidewaysPhoto,
      ],
      [
        "drawing throws",
        () => {
          photoSkia.throwsAt = "drawImage";
        },
        sidewaysPhoto,
      ],
      [
        "the snapshot throws",
        () => {
          photoSkia.throwsAt = "snapshot";
        },
        sidewaysPhoto,
      ],
      [
        "encoding throws",
        () => {
          photoSkia.throwsAt = "encode";
        },
        sidewaysPhoto,
      ],
    ])(
      "should give nothing back, never the sideways photo, when %s",
      async (_name, breakIt, base64) => {
        breakIt();

        const upright = await makePhotoUpright(base64);

        expect(upright).toBeUndefined();
      },
    );

    it.each([
      [
        "the decoder gives nothing",
        () => {
          photoSkia.decodeGivesNothing = true;
        },
        { data: 1, image: 0, surface: 0, snapshot: 0 },
      ],
      [
        "the surface cannot be made",
        () => {
          photoSkia.surfaceCannotBeMade = true;
        },
        { data: 1, image: 1, surface: 0, snapshot: 0 },
      ],
      [
        "the encoder gives nothing",
        () => {
          photoSkia.encodeGivesNothing = true;
        },
        { data: 1, image: 1, surface: 1, snapshot: 1 },
      ],
      [
        "encoding throws",
        () => {
          photoSkia.throwsAt = "encode";
        },
        { data: 1, image: 1, surface: 1, snapshot: 1 },
      ],
      [
        "drawing throws",
        () => {
          photoSkia.throwsAt = "drawImage";
        },
        { data: 1, image: 1, surface: 1, snapshot: 0 },
      ],
    ])("should still dispose of everything it made when %s", async (_name, breakIt, disposed) => {
      breakIt();

      await makePhotoUpright(sidewaysPhoto);

      expect(photoSkia.disposed).toEqual(disposed);
    });
  });

  describe("the development line", () => {
    const originalDev = __DEV__;
    let log: jest.SpyInstance;

    beforeEach(() => {
      log = jest.spyOn(console, "log").mockImplementation(() => undefined);
    });

    afterEach(() => {
      Object.assign(globalThis, { __DEV__: originalDev });
      log.mockRestore();
    });

    it("should say the width and height sent, and nothing of the bytes, in development", async () => {
      await makePhotoUpright(sidewaysPhoto);

      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith("Photo sent upright, 30 x 40");
    });

    it("should say the size that was sent for a photo that was shrunk, and for one turned and shrunk", async () => {
      await makePhotoUpright(jpegBase64({ width: 4_032, height: 3_024 }));
      await makePhotoUpright(jpegBase64({ width: 4_032, height: 3_024, orientation: 6 }));

      expect(log).toHaveBeenNthCalledWith(1, "Photo sent smaller, 1280 x 960");
      expect(log).toHaveBeenNthCalledWith(2, "Photo sent upright and smaller, 960 x 1280");
    });

    it("should say the size of a photo that was passed through", async () => {
      await makePhotoUpright(jpegBase64({ width: 30, height: 40 }));

      expect(log).toHaveBeenCalledWith("Photo sent as taken, 30 x 40");
    });

    it("should say nothing in production", async () => {
      Object.assign(globalThis, { __DEV__: false });

      await makePhotoUpright(sidewaysPhoto);
      await makePhotoUpright(jpegBase64({ width: 30, height: 40 }));

      expect(log).not.toHaveBeenCalled();
    });

    it("should say nothing about a photo that could not be turned", async () => {
      photoSkia.decodeGivesNothing = true;

      await makePhotoUpright(sidewaysPhoto);

      expect(log).not.toHaveBeenCalled();
    });
  });
});
