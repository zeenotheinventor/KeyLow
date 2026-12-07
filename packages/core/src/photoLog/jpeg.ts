/*
 * Reads and cleans a JPEG from its bytes alone, with no Node, Deno or DOM API, so the app, the server and the
 * eval harness share it. It walks the marker segments of the file and nothing more: it never decodes a picture.
 */

const MARKER_PREFIX = 0xff;
const START_OF_IMAGE = 0xd8;
const END_OF_IMAGE = 0xd9;
const START_OF_SCAN = 0xda;
const COMMENT = 0xfe;
const FIRST_APPLICATION_MARKER = 0xe0;
const LAST_APPLICATION_MARKER = 0xef;
const FIRST_RESTART_MARKER = 0xd0;
const LAST_RESTART_MARKER = 0xd7;
const TEMPORARY_MARKER = 0x01;
const FIRST_FRAME_MARKER = 0xc0;
const LAST_FRAME_MARKER = 0xcf;
// Inside the frame markers' range but not frames: the Huffman table, a reserved marker and the arithmetic conditioning.
const NOT_FRAME_MARKERS: readonly number[] = [0xc4, 0xc8, 0xcc];
// A frame segment is its marker (2), its length (2), the precision (1), the height (2) and the width (2).
const FRAME_SEGMENT_MIN_BYTES = 9;

export type JpegReading =
  { ok: true; width: number; height: number } | { ok: false; reason: "not_jpeg" | "truncated" };

/** One marker segment: its marker and where it lies in the bytes, from its `0xFF` to its end. A scan's end is the end of its entropy data. */
type Segment = { marker: number; start: number; end: number };

type Walk = {
  segments: Segment[];
  /** How the walk ended: at the end of image, at the end of the bytes, or at bytes that are not a segment. */
  stoppedAt: "end_of_image" | "end_of_bytes" | "not_a_segment";
};

const isStandalone = (marker: number): boolean =>
  marker === TEMPORARY_MARKER ||
  marker === START_OF_IMAGE ||
  marker === END_OF_IMAGE ||
  (marker >= FIRST_RESTART_MARKER && marker <= LAST_RESTART_MARKER);

const isFrame = (marker: number): boolean =>
  marker >= FIRST_FRAME_MARKER &&
  marker <= LAST_FRAME_MARKER &&
  !NOT_FRAME_MARKERS.includes(marker);

// Where the entropy data of a scan ends: at the next marker that is not a stuffed 0xFF 0x00, a restart or a fill byte.
function endOfEntropyData(bytes: Uint8Array, from: number): { end: number; closed: boolean } {
  let position = from;
  while (position < bytes.length) {
    if (bytes[position] !== MARKER_PREFIX) {
      position += 1;
    } else if (position + 1 >= bytes.length) {
      return { end: bytes.length, closed: false };
    } else {
      const next = bytes[position + 1] ?? 0;
      const isPartOfData =
        next === 0x00 ||
        next === MARKER_PREFIX ||
        (next >= FIRST_RESTART_MARKER && next <= LAST_RESTART_MARKER);
      if (!isPartOfData) {
        return { end: position, closed: true };
      }
      position += next === MARKER_PREFIX ? 1 : 2;
    }
  }

  return { end: bytes.length, closed: false };
}

/** The segments of the file in order, from the start of image, up to the end of image or the first thing that is not a segment. */
function walkSegments(bytes: Uint8Array): Walk {
  const segments: Segment[] = [];
  let position = 0;
  while (position < bytes.length) {
    if (bytes[position] !== MARKER_PREFIX) {
      return { segments, stoppedAt: "not_a_segment" };
    }
    // Any number of 0xFF fill bytes may come before a marker.
    let markerPosition = position + 1;
    while (bytes[markerPosition] === MARKER_PREFIX) {
      markerPosition += 1;
    }
    const marker = bytes[markerPosition];
    if (marker === undefined) {
      return { segments, stoppedAt: "end_of_bytes" };
    }
    if (marker === 0x00 || (segments.length === 0 && marker !== START_OF_IMAGE)) {
      return { segments, stoppedAt: "not_a_segment" };
    }
    const start = markerPosition - 1;
    if (isStandalone(marker)) {
      segments.push({ marker, start, end: markerPosition + 1 });
      if (marker === END_OF_IMAGE) {
        return { segments, stoppedAt: "end_of_image" };
      }
      position = markerPosition + 1;
    } else {
      const length = ((bytes[markerPosition + 1] ?? 0) << 8) | (bytes[markerPosition + 2] ?? 0);
      const headerEnd = markerPosition + 1 + length;
      if (markerPosition + 2 >= bytes.length || headerEnd > bytes.length) {
        return { segments, stoppedAt: "end_of_bytes" };
      }
      if (length < 2) {
        return { segments, stoppedAt: "not_a_segment" };
      }
      if (marker === START_OF_SCAN) {
        const entropy = endOfEntropyData(bytes, headerEnd);
        segments.push({ marker, start, end: entropy.end });
        if (!entropy.closed) {
          return { segments, stoppedAt: "end_of_bytes" };
        }
        position = entropy.end;
      } else {
        segments.push({ marker, start, end: headerEnd });
        position = headerEnd;
      }
    }
  }

  return { segments, stoppedAt: "end_of_bytes" };
}

/**
 * Whether the bytes are a JPEG and, if so, its size in pixels, read from the first start of frame segment
 * (0xC0 to 0xCF except 0xC4, 0xC8 and 0xCC). `truncated` is a JPEG that ends before its frame.
 */
export function readJpeg(bytes: Uint8Array): JpegReading {
  const { segments, stoppedAt } = walkSegments(bytes);
  if (segments[0]?.marker !== START_OF_IMAGE) {
    return { ok: false, reason: "not_jpeg" };
  }
  const frame = segments.find((candidate) => isFrame(candidate.marker));
  if (frame === undefined) {
    return { ok: false, reason: stoppedAt === "end_of_bytes" ? "truncated" : "not_jpeg" };
  }
  if (frame.end - frame.start < FRAME_SEGMENT_MIN_BYTES) {
    return { ok: false, reason: "not_jpeg" };
  }
  const height = ((bytes[frame.start + 5] ?? 0) << 8) | (bytes[frame.start + 6] ?? 0);
  const width = ((bytes[frame.start + 7] ?? 0) << 8) | (bytes[frame.start + 8] ?? 0);

  return width > 0 && height > 0 ? { ok: true, width, height } : { ok: false, reason: "not_jpeg" };
}

const isMetadata = (marker: number): boolean =>
  marker === COMMENT || (marker > FIRST_APPLICATION_MARKER && marker <= LAST_APPLICATION_MARKER);

/**
 * The JPEG with every APP1 to APP15 segment (Exif, any location, the colour profile) and every comment
 * removed. The JFIF segment, the tables, the frame, the scans and their entropy data stay as they were, so a
 * JPEG with none of them comes back equal. Anything after the end of image is dropped, because a trailer can
 * hold metadata, and so are bytes that are not a segment. Give it bytes `readJpeg` accepted.
 * It gives back null for a file with no start of scan or no end of image reached by the walk (a frame and nothing
 * more, a file cut short, or bytes that stop being segments), so the bytes it returns always hold a scan and end
 * in the end of image. `readJpeg` alone accepts a file with a frame and no scan.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array | null {
  const { segments, stoppedAt } = walkSegments(bytes);
  if (stoppedAt !== "end_of_image" || !segments.some(({ marker }) => marker === START_OF_SCAN)) {
    return null;
  }
  const kept = segments.filter(({ marker }) => !isMetadata(marker));
  const stripped = new Uint8Array(kept.reduce((total, { start, end }) => total + end - start, 0));
  let offset = 0;
  for (const { start, end } of kept) {
    stripped.set(bytes.subarray(start, end), offset);
    offset += end - start;
  }

  return stripped;
}
