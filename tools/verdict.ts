// How a check that measures ends: it prints what it found, and fails its run when one of the
// things it is for is not true. A check that prints a problem and passes cannot fail.
/**
 * `expected` names each thing the check is for, and says whether it held. Build it from typed
 * values, not from what was printed: a field read from that is not typed, and one that is not there
 * reads as `undefined`, so a check of it could not fail.
 */
export function verdict(found: object, expected: Record<string, boolean>) {
  const wrong = Object.keys(expected).filter((name) => !expected[name]);
  console.log(JSON.stringify({ ...found, wrong }, null, 1));
  process.exitCode = wrong.length > 0 ? 1 : 0;
}
