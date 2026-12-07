// Serves the Messages API mock of the integration suite on its own port, in development mode, until Ctrl-C
// (KEY-1183). A photo taken on a development build then comes back as foods from the local stack, with no model
// call. It is for local runs only. Run it with `pnpm --filter @keylow/db mock:serve`, which bundles core for it.
import { startOffMockOrExplain } from "../test/integration/support/functionsLane";
import { offMockPort } from "../test/integration/support/offMock";

try {
  const close = await startOffMockOrExplain({ developmentMode: true });
  console.log(`The Messages API mock is serving in development mode on port ${offMockPort}.`);
  console.log(
    "Switch the photo answer with POST /__mock/anthropic/dev-photo. Press Ctrl-C to stop.",
  );
  process.once("SIGINT", () => {
    void close().finally(() => process.exit(0));
  });
} catch (caught) {
  console.error(caught instanceof Error ? caught.message : String(caught));
  process.exit(1);
}
