import { useQuery } from "@tanstack/react-query";

import { useSupabase } from "../KeyLowProvider";
import { keys } from "../queryKeys";
import { getPhotoFeatures } from "../repos/photoLog";

/** How long the server's answer about photo logging is trusted, ten minutes. */
export const PHOTO_FEATURES_STALE_MS = 600_000;

/**
 * Whether the app may show its camera button: true only when the server's features route said `photo: true`.
 * Loading, an error (a 500, a malformed body, a dropped connection), being offline with nothing cached and
 * an unknown answer are all false, so a person never sees a button the server would refuse. The answer is
 * a single yes or no and is the only photo value the offline cache may keep (`keys.assistant.photoFeatures`),
 * so a cold start offline remembers the last one. When a refetch fails the last known answer is kept, and
 * with nothing cached the answer is `false`.
 */
export function usePhotoLogAvailable(): boolean {
  const client = useSupabase();

  const { data } = useQuery({
    queryKey: keys.assistant.photoFeatures,
    queryFn: ({ signal }) => getPhotoFeatures(client, signal),
    staleTime: PHOTO_FEATURES_STALE_MS,
  });

  return data?.photo === true;
}
