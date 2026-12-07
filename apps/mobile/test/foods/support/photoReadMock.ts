import type * as ApiClient from "@keylow/api-client";
import type { PhotoClientOutcome } from "@keylow/core";

type Read = (base64: string, options?: { signal?: AbortSignal }) => Promise<PhotoClientOutcome>;

export const photoRead = { read: jest.fn<ReturnType<Read>, Parameters<Read>>() };

export function resetPhotoRead(): void {
  photoRead.read.mockReset();
  photoRead.read.mockResolvedValue({ kind: "no_food" });
}

/** A read that stays pending until the test settles it, so a test can act while a photo is being read. */
export function holdPhotoRead(): { settle: (outcome: PhotoClientOutcome) => void } {
  let settle: (outcome: PhotoClientOutcome) => void = () => undefined;
  photoRead.read.mockReturnValue(
    new Promise<PhotoClientOutcome>((resolve) => {
      settle = resolve;
    }),
  );
  return {
    settle: (outcome) => {
      settle(outcome);
    },
  };
}

// The real keys and helpers stay in place. Only the photo hook is replaced, at the api-client boundary.
export const mockPhotoApiClient = {
  ...jest.requireActual<typeof ApiClient>("@keylow/api-client"),
  usePhotoRead: () => ({ read: photoRead.read, isReading: false }),
};
