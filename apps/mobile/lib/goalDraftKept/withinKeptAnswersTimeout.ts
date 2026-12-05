/** How long a step on the kept goal answers is waited for before the app goes on without it. */
export const KEPT_ANSWERS_STEP_TIMEOUT_IN_MILLISECONDS = 2000;

/**
 * The step's result, or `timedOut` when the step has not finished in time. The step is not stopped, it is only
 * no longer waited for, so a keychain that is slow or never answers cannot hold the app up.
 */
export async function withinKeptAnswersTimeout<Result>(
  step: Promise<Result>,
  timedOut: Result,
): Promise<Result> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<Result>((resolve) => {
    timer = setTimeout(() => {
      resolve(timedOut);
    }, KEPT_ANSWERS_STEP_TIMEOUT_IN_MILLISECONDS);
  });

  try {
    return await Promise.race([step, timeUp]);
  } finally {
    clearTimeout(timer);
  }
}
