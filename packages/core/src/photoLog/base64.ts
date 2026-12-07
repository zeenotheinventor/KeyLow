/*
 * Standard base64 (RFC 4648, with padding) over `Uint8Array`, written by hand so it runs the same in Node,
 * Deno and Hermes with no `Buffer`, `atob` or `btoa`.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const PADDING = "=";
const BITS_PER_CHARACTER = 6;
const BYTE_MASK = 0xff;

const DECODE_TABLE = new Map(Array.from(ALPHABET, (character, index) => [character, index]));

export function bytesToBase64(bytes: Uint8Array): string {
  const groups: string[] = [];
  for (let index = 0; index < bytes.length; index += 3) {
    const [first = 0, second = 0, third = 0] = bytes.subarray(index, index + 3);
    const group = (first << 16) | (second << 8) | third;
    const count = Math.min(3, bytes.length - index);
    groups.push(
      [0, 1, 2, 3]
        .map((place) =>
          place <= count
            ? ALPHABET.charAt((group >> (18 - place * BITS_PER_CHARACTER)) & 0x3f)
            : PADDING,
        )
        .join(""),
    );
  }

  return groups.join("");
}

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

/** The bytes the text spells, or null when it is not padded standard base64. */
export function base64ToBytes(text: string): Uint8Array | null {
  if (!BASE64_PATTERN.test(text)) {
    return null;
  }
  const padding = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0;
  const bytes = new Uint8Array((text.length / 4) * 3 - padding);
  let written = 0;
  for (let index = 0; index < text.length; index += 4) {
    let group = 0;
    for (let place = 0; place < 4; place += 1) {
      group = (group << BITS_PER_CHARACTER) | (DECODE_TABLE.get(text.charAt(index + place)) ?? 0);
    }
    for (let shift = 16; shift >= 0 && written < bytes.length; shift -= 8) {
      bytes[written] = (group >> shift) & BYTE_MASK;
      written += 1;
    }
  }

  return bytes;
}
