import { PHOTO_TARGET_LONG_EDGE_PX } from "./limits";

type PictureSize = { text: string; width: number; height: number };

const SIZE_PATTERN = /^(\d+)x(\d+)$/;

// A size the camera lists as `<width>x<height>`. Names such as `Photo` and `High` are not sizes.
function parseSize(text: string): PictureSize | undefined {
  const match = SIZE_PATTERN.exec(text);
  if (match === null) {
    return undefined;
  }
  const width = Number(match[1]);
  const height = Number(match[2]);

  return Number.isSafeInteger(width) && Number.isSafeInteger(height) && width > 0 && height > 0
    ? { text, width, height }
    : undefined;
}

const longEdgeOf = ({ width, height }: PictureSize) => Math.max(width, height);
const areaOf = ({ width, height }: PictureSize) => width * height;

// The order the answer does not depend on: wider first, then taller, so two sizes that tie never depend on the list's order.
const byShape = (first: PictureSize, second: PictureSize) =>
  second.width - first.width || second.height - first.height;

/**
 * The picture size to ask the camera for: of the sizes it lists, the one with the largest area whose long edge
 * is at most `PHOTO_TARGET_LONG_EDGE_PX`. When none fits, the one with the smallest long edge. `undefined`
 * when no entry is a size, and the app then leaves the prop unset and relies on the server's check.
 */
export function choosePhotoPictureSize(available: readonly string[]): string | undefined {
  const sizes = available.flatMap((text) => parseSize(text) ?? []);
  const fitting = sizes.filter((size) => longEdgeOf(size) <= PHOTO_TARGET_LONG_EDGE_PX);

  const chosen =
    fitting.length > 0
      ? [...fitting].sort(
          (first, second) => areaOf(second) - areaOf(first) || byShape(first, second),
        )
      : [...sizes].sort(
          (first, second) => longEdgeOf(first) - longEdgeOf(second) || byShape(first, second),
        );

  return chosen[0]?.text;
}
