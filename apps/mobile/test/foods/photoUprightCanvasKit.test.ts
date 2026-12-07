/**
 * @jest-environment @shopify/react-native-skia/jestEnv.js
 */
import { base64ToBytes, readJpeg, readJpegOrientation } from "@keylow/core";
import "@shopify/react-native-skia/jestSetup.js";
import { AlphaType, ColorType, Skia } from "@shopify/react-native-skia";

import { makePhotoUpright } from "../../components/PhotoCapture/photoUpright";

// The one test that draws with a real Skia, the WebAssembly CanvasKit, to prove the turn and its matrix put the
// picture upright. The phones' own Skia is proved on a simulator and an emulator, not here.
jest.unmock("@shopify/react-native-skia");

// 40 x 30, made by a script and not a photo: columns 0 to 19 pure red and 20 to 39 pure blue, with one Exif
// segment, Orientation 6. Upright it is 30 x 40, red on the top half and blue on the bottom half.
const redLeftBlueRight =
  "/9j/4AAQSkZJRgABAQAASABIAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9sAQwABAQEBAQECAQECAwICAgMEAwMDAwQFBAQEBAQFBgUFBQUFBQYGBgYGBgYGBwcHBwcHCAgICAgJCQkJCQkJCQkJ/9sAQwEBAQECAgIEAgIECQYFBgkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJ/90ABAAD/9oADAMBAAIRAxEAPwD8X6KKK/ynP+/g+Q/2qv8AmA/9vX/tGvkOvrz9qr/mA/8Ab1/7Rr5Dr/v8/Yl/8oxcM/8Ac3/6nYo/4h/2vf8AykTxD/3K/wDqFhwooor/AFUP81z/0Pxfooor/Kc/7+D5D/aq/wCYD/29f+0a+Q6+vP2qv+YD/wBvX/tGvkOv+/z9iX/yjFwz/wBzf/qdij/iH/a9/wDKRPEP/cr/AOoWHCiiiv8AVQ/zXP/Z";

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

  it("should turn a 40 x 30 JPEG with Orientation 6 into 30 x 40 with red on top and blue below", async () => {
    const upright = await makePhotoUpright(redLeftBlueRight);

    const bytes = base64ToBytes(upright ?? "") ?? new Uint8Array();
    expect(readJpeg(bytes)).toEqual({ ok: true, width: 30, height: 40 });
    expect(readJpegOrientation(bytes)).toBeNull();
    // A JPEG is lossy, so a flat colour comes back a shade off.
    const [topRed = 0, topGreen = 255, topBlue = 255] = pixelAt(bytes, 15, 5);
    const [bottomRed = 255, bottomGreen = 255, bottomBlue = 0] = pixelAt(bytes, 15, 35);
    expect(topRed).toBeGreaterThan(220);
    expect(topGreen).toBeLessThan(40);
    expect(topBlue).toBeLessThan(40);
    expect(bottomBlue).toBeGreaterThan(220);
    expect(bottomRed).toBeLessThan(40);
    expect(bottomGreen).toBeLessThan(40);
  });
});
