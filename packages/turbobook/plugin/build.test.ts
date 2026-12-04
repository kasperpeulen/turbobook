// What the strict static build asks of a story's run.
import assert from 'node:assert/strict';

import { test } from 'vitest';

import type { Json, ServerReport, Status } from '../src/shared/contracts.ts';
import { shortfall } from './build.ts';

const fact = (kind: string, value: Json): ServerReport => ({
  kind,
  storyId: 'thing--one',
  value,
  at: 0,
  by: 'collector',
  rev: 'build',
});
const story = (
  facts: ServerReport[],
  { tags = [] as string[], status = undefined as Status | undefined } = {},
) => ({ tags, status, reports: Object.fromEntries(facts.map((each) => [each.kind, each])) });
const played = fact('core/render', { phase: 'played' });

test('a story that ran to its end and reported no error passes', () => {
  assert.equal(shortfall(story([played, fact('core/height', { height: 100 })])), undefined);
  assert.equal(
    shortfall(story([played, fact('a11y/result', { status: 'warning' })], { status: 'warning' })),
    undefined,
  );
});

test('a story that did not run, did not finish, failed or reported an error does not', () => {
  assert.equal(shortfall(story([])), 'it did not run');
  // Its play function never ended: the browser gave up and kept what there was.
  assert.equal(
    shortfall(story([fact('core/render', { phase: 'rendered' })])),
    'it did not run to its end: it got as far as "rendered"',
  );
  assert.equal(
    shortfall(
      story(
        [
          fact('core/render', {
            phase: 'failed',
            status: 'error',
            error: { message: 'It broke.\n  at play' },
          }),
        ],
        { status: 'error' },
      ),
    ),
    'it failed: It broke.',
  );
  assert.equal(
    shortfall(story([played, fact('a11y/result', { status: 'error' })], { status: 'error' })),
    'it reported an error (a11y/result)',
  );
});

test('a story tagged `!test` is not a test: it passes whatever it did', () => {
  assert.equal(shortfall(story([], { tags: ['!test'] })), undefined);
  assert.equal(
    shortfall(
      story([fact('core/render', { phase: 'failed', status: 'error' })], {
        tags: ['experimental', '!test'],
        status: 'error',
      }),
    ),
    undefined,
  );
});
