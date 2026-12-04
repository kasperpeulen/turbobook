// A unit test of the project's own, next to its stories: it runs in Node, in Vitest's root project.
import { expect, test } from 'vitest';

test('a unit test of the project runs in Node', () => {
  expect(typeof document).toBe('undefined');
  expect(1 + 1).toBe(2);
});
