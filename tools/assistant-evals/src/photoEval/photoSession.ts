import { setAssistantConsent } from "@keylow/api-client";

import { readSupabaseStatus } from "../../../../packages/db/scripts/supabaseStatus.ts";
import { createFixtureUser } from "../fixtureUser.ts";
import { PhotoRouteError, PhotoSessionError } from "./runner.ts";

import type { PhotoSession, TimeWindow, UsageRow } from "./runner.ts";

// packages/db, which holds the Supabase project the CLI reads the stack status for.
const databaseWorkdir = new URL("../../../../packages/db", import.meta.url).pathname;

/** The app's own bound on a call to an Edge Function (`FUNCTIONS_REQUEST_TIMEOUT_MS` in the mobile app). */
const PHOTO_REQUEST_TIMEOUT_MILLISECONDS = 60_000;

/**
 * The session of a run against the local stack: a new eval user with the assistant consent, the served
 * `assistant/photo` route called as that user, and that user's own `photo_read` usage rows. Closing it removes
 * the user. Not covered by a unit test, because it needs the stack: the runner is tested against a fake of it.
 */
export async function openLocalPhotoSession(): Promise<PhotoSession> {
  const stack = await readSupabaseStatus(databaseWorkdir);
  const user = await createFixtureUser(stack, { namePrefix: "photo-eval" });
  try {
    // Without the consent the route refuses the photo with `consent_needed`. It is the app's own write.
    await setAssistantConsent(user.client, user.id, true);
  } catch (error) {
    await user.remove().catch(() => undefined);
    throw error;
  }

  const postPhoto = async (image: string): Promise<unknown> => {
    const { data } = await user.client.auth.getSession();
    if (data.session === null) {
      throw new PhotoSessionError("The eval user has no session");
    }
    const response = await fetch(`${stack.apiUrl}/functions/v1/assistant/photo`, {
      method: "POST",
      headers: {
        apikey: stack.anonKey,
        Authorization: `Bearer ${data.session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ image }),
      signal: AbortSignal.timeout(PHOTO_REQUEST_TIMEOUT_MILLISECONDS),
    });
    if (!response.ok) {
      throw new PhotoRouteError(response.status);
    }

    return response.json();
  };

  const readUsage = async ({ from, to }: TimeWindow): Promise<readonly UsageRow[]> => {
    const { data, error } = await user.client
      .from("assistant_usage")
      .select("id,model,cost_usd_micros")
      .eq("route", "photo_read")
      .gte("created_at", from.toISOString())
      .lte("created_at", to.toISOString())
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) {
      throw new PhotoSessionError(`Could not read assistant_usage (${error.code})`);
    }

    return data.map(({ id, model, cost_usd_micros }) => ({
      id,
      model,
      costUsdMicros: cost_usd_micros,
    }));
  };

  return { postPhoto, readUsage, close: () => user.remove() };
}
