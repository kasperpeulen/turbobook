import { story } from '../../turbobook/.turbobook/fixtures.ts';
import { inManager, type Manager } from '../../turbobook/.turbobook/in-manager.tsx';
import preview from '../../turbobook/.turbobook/preview.tsx';
import A11yPanel from './panel.tsx';
import type { A11yResult, A11yRule } from './report.ts';

const ID = 'fixture-notice--hard-to-read';
const url = `/story/${ID}?panel=accessibility`;

const contrast: A11yRule = {
  id: 'color-contrast',
  help: 'Elements must meet minimum color contrast ratio thresholds',
  description:
    'Ensure the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/color-contrast',
  impact: 'serious',
  tags: ['wcag2aa'],
  total: 2,
  nodes: [
    {
      target: ['.notice > p'],
      html: '<p style="color: #b8bcc0">After that, your projects can be read and not changed.</p>',
      summary:
        'Fix any of the following:\n  Element has insufficient color contrast of 1.91 (foreground color: #b8bcc0, background color: #ffffff). Expected contrast ratio of 4.5:1',
    },
    {
      target: ['.notice small'],
      html: '<small style="color: #c4c8cc">Cancel any time.</small>',
      summary:
        'Fix any of the following:\n  Element has insufficient color contrast of 1.62 (foreground color: #c4c8cc, background color: #ffffff). Expected contrast ratio of 4.5:1',
    },
  ],
};
const label: A11yRule = {
  id: 'label',
  help: 'Form elements must have labels',
  description: 'Ensure every form element has a label',
  helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/label',
  impact: 'critical',
  tags: ['wcag2a'],
  total: 1,
  nodes: [
    {
      target: ['input[type="email"]'],
      html: '<input type="email">',
      summary:
        'Fix any of the following:\n  Form element does not have an implicit (wrapped) <label>',
    },
  ],
};
const passed = (id: string, help: string): A11yRule => ({
  id,
  help,
  description: help,
  helpUrl: `https://dequeuniversity.com/rules/axe/4.10/${id}`,
  tags: ['wcag2a'],
  total: 1,
  nodes: [{ target: ['.notice'] }],
});

/** What the server's last run of the story found: two rules that failed, two that passed. */
const RESULT: A11yResult = {
  status: 'warning',
  count: 2,
  violations: [contrast, label],
  passes: [
    passed('button-name', 'Buttons must have discernible text'),
    passed('document-title', 'Documents must have a <title> element to aid in navigation'),
  ],
  incomplete: [],
};

const panel = (more: Manager = {}, result: A11yResult | null = RESULT) =>
  inManager({
    path: 'story/$storyId',
    url,
    panels: [{ name: 'accessibility', title: 'Accessibility', fact: 'a11y/result' }],
    ...more,
    answers: {
      [`story/${ID}`]: story(ID, { title: 'Fixture/Notice', name: 'Hard To Read' }),
      [`a11y/${ID}`]: { result },
      ...more.answers,
    },
  });

const meta = preview.meta({
  title: 'Panels/Accessibility',
  component: A11yPanel,
  parameters: { layout: 'fullscreen', ...panel() },
});

/** Three lists, as in Storybook: the rules that failed, those that passed, and those axe could not decide. A rule is a line: what it asks for, how bad it is, and how many elements it has. */
export const Default = meta.story({
  play: ({ canvas, expect }) => {
    expect(canvas.getByTestId('a11y-count-violations')).toHaveTextContent('2');
    expect(canvas.getAllByTestId('a11y-rule')).toHaveLength(2);
  },
});

/**
 * Open, a rule says what to do about it and lists its elements. Each can be jumped to: a line
 * around it alone in the story, scrolled into view, as the story's own global `a11yHighlight`.
 */
export const JumpToAnElement = meta.story({
  play: async ({ canvas, userEvent, expect }) => {
    await userEvent.click(canvas.getByRole('button', { name: /minimum color contrast/ }));
    const [first, second] = canvas.getAllByTestId('a11y-element');
    expect(canvas.getAllByTestId('a11y-element')).toHaveLength(2);
    const jump = canvas.getAllByRole('button', { name: 'Jump to element' });
    await userEvent.click(jump[1]);
    expect(jump[1]).toHaveAttribute('aria-pressed', 'true');
    expect(second).toHaveAttribute('data-chosen', 'true');
    expect(first).not.toHaveAttribute('data-chosen');
    // The whole rule is not highlighted: one element of it is.
    expect(
      canvas.getByRole('button', { name: 'Highlight color-contrast in the story' }),
    ).toHaveAttribute('aria-pressed', 'false');
  },
});

/** "Copy link" copies a link to this page with the element chosen: `?a11y=violations.color-contrast.2`. */
export const CopyALink = meta.story({
  play: async ({ canvas, userEvent, expect, spyOn }) => {
    const copy = spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    await userEvent.click(canvas.getByRole('button', { name: /minimum color contrast/ }));
    await userEvent.click(canvas.getAllByRole('button', { name: 'Copy link' })[1]);
    expect(await canvas.findByRole('button', { name: 'Copied' })).toBeVisible();
    expect(new URL(copy.mock.calls[0][0]).searchParams.get('a11y')).toBe(
      'violations.color-contrast.2',
    );
  },
});

/** The check itself failed: its message takes the place of the lists. */
export const TheCheckFailed = meta.story({
  parameters: panel(
    {},
    { ...RESULT, violations: [], passes: [], error: { message: 'axe is not loaded' } },
  ),
  play: ({ canvas, expect }) => {
    expect(canvas.getByTestId('a11y-error')).toHaveTextContent('axe is not loaded');
  },
});

/** Before any run the server knows nothing: three lists without counts, which the tab's own check fills. Their places are kept. */
export const NothingKnownYet = meta.story({ parameters: panel({}, null) });
