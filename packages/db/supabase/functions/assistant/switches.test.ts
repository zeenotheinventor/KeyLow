import { assert, assertFalse } from "@std/assert";

import { isSwitchOn } from "./switches.ts";

Deno.test("a switch is on for 1 or true, trimmed, in any case", () => {
  assert(isSwitchOn("1"));
  assert(isSwitchOn("true"));
  assert(isSwitchOn(" TRUE "));
});

Deno.test("a switch is off when unset, empty or anything else", () => {
  assertFalse(isSwitchOn(undefined));
  assertFalse(isSwitchOn(""));
  assertFalse(isSwitchOn("0"));
  assertFalse(isSwitchOn("false"));
  assertFalse(isSwitchOn("yes please"));
});
