// assistant: the one Edge Function behind the in-app assistant. It checks who may take a turn
// (the kill switch, consent, the entitlement, the daily turns, the monthly spend), and serves the
// status, turn, conversations and undo routes. The turn loop itself is `turn.ts`.
//
// Things to know when changing this file:
// - Every failed gate is a typed notice with a code, never words. The app words it from core.
// - Nothing here logs or reports the message text. A log line holds the user, the route, the gate
//   and the duration.
import { requireUser } from "../_shared/auth.ts";
import { createGenerationServices } from "../_shared/assistant/generate.ts";
import { createPhotoReader } from "../_shared/assistant/photoRead.ts";
import { createFoodPickService } from "../_shared/assistant/recipeParse.ts";
import { toolRegistry } from "../_shared/assistant/registry.ts";
import { createActionStore } from "../_shared/assistant/store.ts";
import { candidatesOfWords, readFoodAndPortions } from "../_shared/assistant/tools/foodMatching.ts";
import { undoAction } from "../_shared/assistant/undo.ts";
import { PHOTO_ROUTE_DEADLINE_MS } from "../_shared/core.ts";
import { createCallerClient, createServiceClient } from "../_shared/clients.ts";
import { handle } from "../_shared/http.ts";
import { labelled, reportError } from "../_shared/report.ts";
import { runInBackground } from "../_shared/runtime.ts";
import { createAccessStore } from "./gates.ts";
import { createRefundStore } from "./refunds.ts";
import { createAssistantHandler } from "./routes.ts";
import { isSwitchOn } from "./switches.ts";
import { createModelClient, createRunTurn, createToolListCache } from "./turn.ts";
import { createTurnStore } from "./turnStore.ts";
import { hasPrice, recordUsage } from "./usage.ts";

import { connectToolServer } from "../_shared/assistant/mcpClient.ts";

import type { ToolContext } from "../_shared/assistant/tool.ts";
import type { FoodAndPortions } from "../_shared/assistant/tools/foodMatching.ts";

const nilId = "00000000-0000-0000-0000-000000000000";

// One for the life of the function instance, because a request builds the handler anew.
const toolListCache = createToolListCache();

Deno.serve(
  handle("assistant", (request) => {
    const service = createServiceClient();
    const turns = createTurnStore(service);
    const handler = createAssistantHandler({
      authenticate: requireUser,
      access: createAccessStore(service),
      turns,
      refunds: createRefundStore(service),
      undoWith: (undoRequest, userId) => {
        // Undo runs outside a turn, so the context carries a nil turn, no message and no day.
        const actions = createActionStore(service);
        const context: ToolContext = {
          caller: createCallerClient(undoRequest),
          actions,
          previousValueOf: (action) => actions.previousValueOf(action, userId),
          userId,
          turn: {
            id: nilId,
            conversationId: nilId,
            userMessageText: null,
            personsWords: null,
            localDate: "1970-01-01",
            localTime: null,
          },
          registry: toolRegistry,
          allowedTools: undefined,
          reportError,
        };
        return (actionId) => undoAction(context, actionId);
      },
      // A photo (ADR 0006, Amendment 9): the image call and the food choice share the usage recorder, the keys and
      // the food search of the recipe import and the kitchen, and search under the caller's JWT.
      readPhotoWith: (photoRequest, userId) => {
        const caller = createCallerClient(photoRequest);
        const readEnv = (name: string) => Deno.env.get(name);
        const recordPhotoUsage = (call: Parameters<typeof recordUsage>[1]) =>
          recordUsage(service, call);
        const foods = new Map<string, Promise<FoodAndPortions | null>>();
        // The two model calls report under their own label, not the `mcp` one they inherit from the kitchen.
        const reportPhoto = labelled(reportError, "photo");
        const read = createPhotoReader({
          readEnv,
          generate: createGenerationServices({
            readEnv,
            recordUsage: recordPhotoUsage,
            report: reportPhoto,
            hasPrice,
          }).generate,
          pickFoods: createFoodPickService({
            route: "photo_read",
            readEnv,
            recordUsage: recordPhotoUsage,
            report: reportPhoto,
          }).pickFoods,
          candidatesOf: (words) => candidatesOfWords({ caller }, words),
          readFood: (foodId) => readFoodAndPortions({ caller }, foodId, foods),
          report: reportError,
          deadlineMilliseconds: PHOTO_ROUTE_DEADLINE_MS,
        });
        return ({ turnId, image, signal }) => read({ userId, turnId, image, signal });
      },
      runTurn: createRunTurn({
        turns,
        toolListCache,
        recordUsage: (call) => recordUsage(service, call),
        runInBackground,
        connect: connectToolServer,
        // Made per turn from the secrets, so a missing key ends that turn and never stops the boot.
        createModelClient: () => createModelClient((name) => Deno.env.get(name)),
        availableTools: toolRegistry.list.map((tool) => ({
          name: tool.name,
          readOnlyHint: tool.annotations.readOnlyHint,
          ...(tool.group === undefined ? {} : { group: tool.group }),
        })),
        // Read per turn. Unset is off, so kitchen tools merge dark (ADR 0006, Amendment 5).
        kitchenEnabled: () => isSwitchOn(Deno.env.get("ASSISTANT_KITCHEN")),
        functionsBaseUrl: () => Deno.env.get("SUPABASE_URL"),
        report: reportError,
        now: () => new Date(),
      }),
      runInBackground,
      now: () => new Date(),
      report: reportError,
    });
    return handler(request);
  }),
);
