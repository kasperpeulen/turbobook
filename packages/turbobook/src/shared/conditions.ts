// Storybook's `if`: an arg is only there while another arg, or a global, passes a test. The manager
// and the story page both read this file, so a condition means the same on both sides of the frame.
import { encodeValue, type Args, type Condition, type Globals } from './contracts.ts';

/** Same value, as far as the encoding that crosses the frame can tell. */
export const sameArg = (a: unknown, b: unknown) =>
  JSON.stringify(encodeValue(a)) === JSON.stringify(encodeValue(b));

export function meets(
  condition: Condition | undefined,
  args: Args,
  globals: Globals = {},
): boolean {
  if (!condition) return true;
  const value = condition.arg !== undefined ? args[condition.arg] : globals[condition.global!];
  if ('eq' in condition) return sameArg(value, condition.eq);
  if ('neq' in condition) return !sameArg(value, condition.neq);
  if ('exists' in condition) return (value !== undefined) === condition.exists;
  return Boolean(value) === (condition.truthy ?? true);
}
