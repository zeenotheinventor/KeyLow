import { describe, expect, it } from "vitest";

import { base64ToBytes, bytesToBase64 } from "../../src/photoLog";

const bytesOfText = (word: string) => Uint8Array.from(word, (letter) => letter.charCodeAt(0));

describe("bytesToBase64", () => {
  it.each([
    ["", ""],
    ["f", "Zg=="],
    ["fo", "Zm8="],
    ["foo", "Zm9v"],
    ["foob", "Zm9vYg=="],
    ["fooba", "Zm9vYmE="],
    ["foobar", "Zm9vYmFy"],
  ])("should write %j as %j", (word, expected) => {
    expect(bytesToBase64(bytesOfText(word))).toBe(expected);
  });

  it("should use the plus and slash of the standard alphabet", () => {
    expect(bytesToBase64(Uint8Array.from([0xfb, 0xff, 0xfe]))).toBe("+//+");
  });
});

describe("base64ToBytes", () => {
  it.each([
    ["Zg==", "f"],
    ["Zm8=", "fo"],
    ["Zm9v", "foo"],
    ["Zm9vYmFy", "foobar"],
    ["", ""],
  ])("should read %j as %j", (text, expected) => {
    expect(base64ToBytes(text)).toEqual(bytesOfText(expected));
  });

  it("should round trip every byte value", () => {
    const everyByte = Uint8Array.from({ length: 256 }, (_, value) => value);

    expect(base64ToBytes(bytesToBase64(everyByte))).toEqual(everyByte);
  });

  it.each(["Zm9", "Zm9v=", "Z===", "Zm 9v", "Zm9v\n", "Zm-v", "Zg==Zg==", "=Zm9"])(
    "should return null for %j, which is not base64",
    (text) => {
      expect(base64ToBytes(text)).toBeNull();
    },
  );
});

describe("base64 of a photo's size", () => {
  it("should round trip the largest photo", () => {
    const largest = Uint8Array.from({ length: 1_500_000 }, (_, index) => index % 251);

    const decoded = base64ToBytes(bytesToBase64(largest));

    // Compared with a loop, because `toEqual` over 1.5 million elements is slow.
    expect(decoded?.length).toBe(largest.length);
    expect(decoded?.every((byte, index) => byte === largest[index])).toBe(true);
  });
});
