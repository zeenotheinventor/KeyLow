/**
 * @jest-environment @shopify/react-native-skia/jestEnv.js
 */
import { base64ToBytes, bytesToBase64, readJpeg, readJpegOrientation } from "@keylow/core";
import "@shopify/react-native-skia/jestSetup.js";
import { AlphaType, ColorType, ImageFormat, Skia } from "@shopify/react-native-skia";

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

  // A 2,000 x 1,000 picture made in memory by the same Skia: red on the left half, blue on the right half, with no
  // Exif. Nothing is written and no photo is kept.
  function bigRedLeftBlueRight(): string {
    const surface = Skia.Surface.Make(2_000, 1_000);
    const canvas = surface?.getCanvas();
    const paint = Skia.Paint();
    paint.setColor(Skia.Color("red"));
    canvas?.drawRect(Skia.XYWHRect(0, 0, 1_000, 1_000), paint);
    paint.setColor(Skia.Color("blue"));
    canvas?.drawRect(Skia.XYWHRect(1_000, 0, 1_000, 1_000), paint);

    return surface?.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 90) ?? "";
  }

  // One big endian Exif segment whose only entry is the Orientation, put straight after the start of image marker.
  function withExifOrientation(bytes: Uint8Array, orientation: number): Uint8Array {
    // prettier-ignore
    const exif = [
      0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08,
      0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ];

    return Uint8Array.from([...bytes.subarray(0, 2), ...exif, ...bytes.subarray(2)]);
  }

  it("should shrink a 2,000 x 1,000 photo to 1,280 x 640 with the picture kept whole", async () => {
    const big = bigRedLeftBlueRight();
    expect(readJpeg(base64ToBytes(big) ?? new Uint8Array())).toEqual({
      ok: true,
      width: 2_000,
      height: 1_000,
    });

    const sent = await makePhotoUpright(big);

    const bytes = base64ToBytes(sent ?? "") ?? new Uint8Array();
    expect(readJpeg(bytes)).toEqual({ ok: true, width: 1_280, height: 640 });
    expect(readJpegOrientation(bytes)).toBeNull();
    expect([pixelColour(bytes, [100, 320]), pixelColour(bytes, [1_180, 320])]).toEqual([
      "red",
      "blue",
    ]);
  });

  // Where the source's red left half and blue right half land after the turn and the shrink, by the Exif meaning:
  // 6 and 5 put the left edge at the top, and 8 and 7 put it at the bottom.
  it.each([
    { orientation: 6, colours: ["red", "blue"] },
    { orientation: 5, colours: ["red", "blue"] },
    { orientation: 8, colours: ["blue", "red"] },
    { orientation: 7, colours: ["blue", "red"] },
  ])(
    "should turn and shrink a 2,000 x 1,000 photo with Orientation $orientation to 640 x 1,280 in one draw",
    async ({ orientation, colours }) => {
      const big = base64ToBytes(bigRedLeftBlueRight()) ?? new Uint8Array();
      const tagged = bytesToBase64(withExifOrientation(big, orientation));
      expect(readJpegOrientation(base64ToBytes(tagged) ?? new Uint8Array())).toBe(orientation);

      const sent = await makePhotoUpright(tagged);

      const bytes = base64ToBytes(sent ?? "") ?? new Uint8Array();
      expect(readJpeg(bytes)).toEqual({ ok: true, width: 640, height: 1_280 });
      expect([pixelColour(bytes, [320, 100]), pixelColour(bytes, [320, 1_180])]).toEqual(colours);
    },
  );

  // 3,840 x 64 of 1 pixel columns, black and white by turns, made in memory by the same Skia. Shrunk 3 times to 1,280,
  // every output pixel covers three source columns, so an averaging draw gives mid grey where skipping pixels gives
  // black or white.
  function alternatingColumns(): string {
    const surface = Skia.Surface.Make(3_840, 64);
    const canvas = surface?.getCanvas();
    canvas?.clear(Skia.Color("white"));
    const paint = Skia.Paint();
    paint.setColor(Skia.Color("black"));
    for (let x = 0; x < 3_840; x += 2) {
      canvas?.drawRect(Skia.XYWHRect(x, 0, 1, 64), paint);
    }

    return surface?.makeImageSnapshot().encodeToBase64(ImageFormat.JPEG, 100) ?? "";
  }

  it("should average a high frequency picture when it shrinks it, and not skip pixels", async () => {
    const sent = await makePhotoUpright(alternatingColumns());

    const bytes = base64ToBytes(sent ?? "") ?? new Uint8Array();
    expect(readJpeg(bytes)).toEqual({ ok: true, width: 1_280, height: 21 });
    const image = Skia.Image.MakeImageFromEncoded(Skia.Data.fromBytes(bytes));
    const row = image?.readPixels(100, 10, {
      width: 1_000,
      height: 1,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    const reds = Array.from({ length: 1_000 }, (_unused, index) => row?.[index * 4] ?? -1);
    expect(reds).toHaveLength(1_000);
    expect(Math.min(...reds)).toBeGreaterThan(80);
    expect(Math.max(...reds)).toBeLessThan(175);
  });
});
