// The check:photos command: `pnpm --filter @keylow/assistant-evals check:photos`, run by hand on a laptop
// (KEY-1168). It never runs in the assistant-evals workflow, because the photos are kept outside the
// repository and the repository is public. A run talks to the served `assistant` function on the local stack.
import { runPhotoCli } from "./photoCli.ts";
import { openLocalPhotoSession } from "./photoSession.ts";

const output = await runPhotoCli(process.argv.slice(2), process.env, {
  openSession: openLocalPhotoSession,
  now: Date.now,
  pause: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
});
if (output.stdout !== "") {
  console.log(output.stdout);
}
if (output.stderr !== "") {
  console.error(output.stderr);
}
process.exitCode = output.exitCode;
