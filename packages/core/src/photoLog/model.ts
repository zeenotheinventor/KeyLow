/** The models the photo call may use, chosen by the function secret `ASSISTANT_PHOTO_MODEL`. */
export const PHOTO_MODELS = ["claude-opus-5-5", "claude-haiku-5-5"] as const;
/** The efforts the photo call may use, chosen by the function secret `ASSISTANT_PHOTO_EFFORT`. */
export const PHOTO_EFFORTS = ["low", "medium"] as const;

export type PhotoModel = (typeof PHOTO_MODELS)[number];
export type PhotoEffort = (typeof PHOTO_EFFORTS)[number];

export const DEFAULT_PHOTO_MODEL: PhotoModel = "claude-opus-5-5";
export const DEFAULT_PHOTO_EFFORT: PhotoEffort = "low";

// A value on the list, or the fallback. Unknown is never an error, because a typo in a secret must not
// switch the feature off. Looking the value up in the list gives it its type with no cast.
function fromList<Allowed extends string>(
  allowed: readonly Allowed[],
  raw: string | undefined,
  fallback: Allowed,
): Allowed {
  const wanted = raw?.trim().toLowerCase();

  return allowed.find((candidate) => candidate === wanted) ?? fallback;
}

export const photoModelOf = (raw: string | undefined): PhotoModel =>
  fromList(PHOTO_MODELS, raw, DEFAULT_PHOTO_MODEL);

export const photoEffortOf = (raw: string | undefined): PhotoEffort =>
  fromList(PHOTO_EFFORTS, raw, DEFAULT_PHOTO_EFFORT);

/** Server side fallbacks are sent to Opus 5.5 only, never to Haiku 5.5. */
export const photoModelTakesFallbacks = (model: PhotoModel): boolean => model === "claude-opus-5-5";
