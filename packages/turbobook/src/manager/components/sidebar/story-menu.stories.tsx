import { useState } from 'react';

import { PANELS, story } from '../../../../.turbobook/fixtures.ts';
import { inManager, type Manager } from '../../../../.turbobook/in-manager.tsx';
import preview from '../../../../.turbobook/preview.tsx';
import { BranchMenu, StoryMenu } from './story-menu.tsx';

const ID = 'example-forms-subscribe--fails-an-assertion';
const manager = (more: Manager = {}) =>
  inManager({
    panels: [...PANELS, { name: 'accessibility', title: 'Accessibility', fact: 'a11y/result' }],
    ...more,
    answers: {
      [`story/${ID}`]: story(ID, {
        title: 'Example/Forms/Subscribe',
        name: 'Fails An Assertion',
        facts: {
          'core/test': { status: 'error', count: 3 },
          'a11y/result': { status: 'warning', count: 1 },
        },
      }),
      ...more.answers,
    },
  });

/** A row's mark, as the tree has it, and the menu it opens: the menu stands at the mark. */
function AtAMark({ children }: { children: (mark: HTMLElement) => React.ReactNode }) {
  const [mark, setMark] = useState<HTMLElement | null>(null);
  return (
    <div className="bg-sidebar h-60 w-[300px] p-4">
      <span className="turbobook-row inline-flex items-center gap-2 text-[14px]">
        Fails An Assertion
        <span ref={setMark} className="turbobook-mark" data-status="error" data-open="" />
      </span>
      {mark && children(mark)}
    </div>
  );
}

const meta = preview.meta({
  title: 'Sidebar/Story Menu',
  component: StoryMenu,
  parameters: { layout: 'fullscreen', ...manager() },
  args: { storyId: ID, onClose: () => {} },
  render: (args) => <AtAMark>{(mark) => <StoryMenu {...args} mark={mark} />}</AtAMark>,
});

/**
 * What the story's last run found, one line per panel that shows it, in the colour of its status:
 * a line leads to that panel. In a static build there is nothing to ask, so that is all.
 */
export const Default = meta.story({
  play: async ({ screen, expect }) => {
    const menu = await screen.findByRole('menu');
    expect(screen.getByRole('menuitem', { name: /Interactions/ })).toHaveTextContent('3');
    expect(screen.getByRole('menuitem', { name: /Accessibility/ })).toHaveTextContent('1');
    expect(menu).not.toHaveTextContent('Run tests');
  },
});

/** Where a server stays it also asks for a run of the story, and opens its file in the editor. */
export const WithAServer = meta.story({
  parameters: manager({ live: true }),
  play: async ({ screen, expect }) => {
    expect(await screen.findByRole('menuitem', { name: 'Run tests' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Open in editor' })).toBeInTheDocument();
  },
});

/** A story that has not run yet: nothing is known, and the menu says so. */
export const NothingKnown = meta.story({
  parameters: manager({ answers: { [`story/${ID}`]: story(ID, { name: 'Fails An Assertion' }) } }),
  play: async ({ screen, expect }) => {
    expect(await screen.findByRole('menu')).toHaveTextContent(
      'Nothing is known of a run of this story.',
    );
  },
});

/** A component or a group has a menu where a server stays: a run of the stories below it. */
export const OfAComponent = meta.story({
  parameters: manager({ live: true }),
  render: () => (
    <AtAMark>
      {(mark) => (
        <BranchMenu name="Subscribe" storyIds={['a', 'b', 'c']} mark={mark} onClose={() => {}} />
      )}
    </AtAMark>
  ),
  play: async ({ screen, expect }) => {
    expect(await screen.findByRole('menuitem', { name: 'Run 3 tests' })).toBeInTheDocument();
  },
});
