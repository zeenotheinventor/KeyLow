/**
 * @jest-environment @shopify/react-native-skia/jestEnv.js
 */
import { base64ToBytes, bytesToBase64, readJpeg, readJpegOrientation } from "@keylow/core";
import "@shopify/react-native-skia/jestSetup.js";
import { AlphaType, ColorType, Skia } from "@shopify/react-native-skia";

import { makePhotoUpright } from "../../components/PhotoCapture/photoUpright";

// The one test that draws with a real Skia, the WebAssembly CanvasKit, to prove the turn and its matrix put the
// picture upright. The phones' own Skia is proved on a simulator and an emulator, not here.
jest.unmock("@shopify/react-native-skia");

// 40 x 30, made by a script and not a photo: columns 0 to 19 pure red and 20 to 39 pure blue, with one Exif
// segment, Orientation 6. Upright it is 30 x 40, red on the top half and blue on the bottom half.
// To make it again: write a 40 x 30 RGB PNG with those columns (a few lines of Python with zlib), convert it with
// `sips -s format jpeg -s formatOptions 90`, delete every APP1 to APP15 segment sips added, and insert after the JFIF
// segment one big endian Exif APP1 whose only entry is tag 0x0112, type SHORT, count 1, value 6.
const redLeftBlueRight =
  "/9j/4AAQSkZJRgABAQAASABIAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwABAQEBAQECAQECAwICAgMEAwMDAwQFBAQEBAQFBgUFBQUFBQYGBgYGBgYGBwcHBwcHCAgICAgJCQkJCQkJCQkJ/9sAQwEBAQECAgIEAgIECQYFBgkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJ/90ABAAD/9oADAMBAAIRAxEAPwD8X6KKK/ynP+/g+Q/2qv8AmA/9vX/tGvkOvrz9qr/mA/8Ab1/7Rr5Dr/v8/Yl/8oxcM/8Ac3/6nYo/4h/2vf8AykTxD/3K/wDqFhwooor/AFUP81z/0Pxfooor/Kc/7+D5D/aq/wCYD/29f+0a+Q6+vP2qv+YD/wBvX/tGvkOv+/z9iX/yjFwz/wBzf/qdij/iH/a9/wDKRPEP/cr/AOoWHCiiiv8AVQ/zXP/Z";

// The same fixture with another Orientation. The value is the two bytes of the one directory entry, 18 bytes after the
// start of the TIFF part, which starts 6 bytes after the "Exif" marker's first letter.
function withOrientation(base64: string, orientation: number): string {
  const bytes = base64ToBytes(base64) ?? new Uint8Array();
  const exifAt = bytes.findIndex(
    (byte, index) => byte === 0x45 && bytes[index + 1] === 0x78 && bytes[index + 2] === 0x69,
  );
  const patched = Uint8Array.from(bytes);
  patched[exifAt + 6 + 19] = orientation;

  return bytesToBase64(patched);
}

// A JPEG is lossy, so a flat colour comes back a shade off: name the colour it is closest to.
function pixelColour(bytes: Uint8Array, [x, y]: number[]): "red" | "blue" | "other" {
  const [red = 0, green = 0, blue = 0] = pixelAt(bytes, x ?? 0, y ?? 0);
  if (red > 220 && green < 40 && blue < 40) {
    return "red";
  }
  return blue > 220 && red < 40 && green < 40 ? "blue" : "other";
}

function pixelAt(bytes: Uint8Array, x: number, y: number): number[] {
  const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
  const pixels = image?.readPixels(x, y, {
    width: 1,
    height: 1,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });

  return Array.from(pixels ?? []);
}

describe("makePhotoUpright with a real Skia", () => {
  beforeEach(() => {
    jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should start from a 40 x 30 fixture that carries Orientation 6", () => {
    const bytes = base64ToBytes(redLeftBlueRight) ?? new Uint8Array();

    expect(readJpeg(bytes)).toEqual({ ok: true, width: 40, height: 30 });
    expect(readJpegOrientation(bytes)).toBe(6);
  });

  // Where each Orientation puts the source's red left half and blue right half, by the Exif meaning:
  // 6 turns a quarter clockwise, so the left edge becomes the top: 30 x 40, red on top, blue below.
  // 8 turns a quarter anticlockwise, so the left edge becomes the bottom: 30 x 40, blue on top, red below.
  // 3 turns half way, so left and right swap: 40 x 30, blue on the left, red on the right.
  // Samples are 5 pixels in from the edge of each half, clear of the 16 pixel chroma blocks around the colour change.
  it.each([
    {
      orientation: 6,
      width: 30,
      height: 40,
      first: [15, 5],
      second: [15, 35],
      colours: ["red", "blue"],
    },
    {
      orientation: 8,
      width: 30,
      height: 40,
      first: [15, 5],
      second: [15, 35],
      colours: ["blue", "red"],
    },
    {
      orientation: 3,
      width: 40,
      height: 30,
      first: [5, 15],
      second: [35, 15],
      colours: ["blue", "red"],
    },
  ])(
    "should turn Orientation $orientation into $width x $height with $colours first then second",
    async ({ orientation, width, height, first, second, colours }) => {
      const upright = await makePhotoUpright(withOrientation(redLeftBlueRight, orientation));

      const bytes = base64ToBytes(upright ?? "") ?? new Uint8Array();
      expect(readJpeg(bytes)).toEqual({ ok: true, width, height });
      expect(readJpegOrientation(bytes)).toBeNull();
      expect([pixelColour(bytes, first), pixelColour(bytes, second)]).toEqual(colours);
    },
  );
});
