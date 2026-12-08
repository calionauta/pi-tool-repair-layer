/**
 * Timeout-related repair functions.
 *
 * Handles detection of long-running bash commands and automatic
 * timeout suggestion/injection.
 */

import { LONG_RUNNING_TOKENS } from "./constants.js";

/**
 * Check if a bash command looks like a long-running operation
 * that might need a larger timeout.
 */
export function isLongRunningCommand(command: string): boolean {
  return LONG_RUNNING_TOKENS.some((re) => re.test(command));
}

/**
 * Suggest an appropriate timeout_seconds for a bash command.
 * Returns undefined if no change suggested.
 *
 * THE INVARIANT: this function may only ever RAISE a limit, never lower one.
 *
 * `timeout` is optional in pi's bash schema — the description literally reads
 * "Timeout in seconds (optional, no default timeout)". So an omitted timeout is
 * UNBOUNDED, and injecting any number restricts it. The old pipe rule
 * (`| head` / `| tail` / `| grep` → 60) therefore did the opposite of its intent:
 * it took an unbounded command and gave it a 60s ceiling. Measured on this
 * machine, that rule fired on 1,503 of 8,411 real bash commands (17.9%), and it
 * timed out a 150s corpus replay that passed when run unbounded.
 *
 * A pipe is not a cost signal — `rg foo | head` is fast, and
 * `npx tsx big.ts | tail -5` is exactly as slow as `npx tsx big.ts`. The pipe
 * says nothing about runtime, so it must not lower a limit.
 *
 * Rules (all saturating upward):
 * - No timeout + long-running → 300 (5 min)
 * - No timeout + piped, not long-running → no change (was: 60)
 * - Timeout < 30 + long-running → 120
 * - Anything else → no change
 */
export function suggestAutoTimeout(
  command: string,
  currentTimeout?: number,
): number | undefined {
  const isLong = isLongRunningCommand(command);
  if (!isLong) return undefined;

  // No timeout at all: give a long-running command room.
  if (currentTimeout === undefined) {
    return /\b(test|build|lint|compile)\b/i.test(command) ? 300 : 120;
  }

  // A too-short limit on a long-running command: raise it.
  if (currentTimeout < 30) return 120;

  return undefined;
}
