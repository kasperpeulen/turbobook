import { CloseIcon } from '@storybook/icons';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { useBrandName } from '../context.tsx';

/** The frame of a settings page: its tabs, and the way back to the page it was opened from. */
export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  const from = useLocation({ select: (location) => location.state.from });
  const brandName = useBrandName();
  const router = useRouter();
  const tab = (page: string, label: string) => (
    <Link to={`/settings/${page}`} search state={{ from }} className="turbobook-tab" replace>
      {label}
    </Link>
  );
  return (
    <>
      <title>{`${title} ⋅ ${brandName}`}</title>
      <nav className="border-border flex h-10 shrink-0 items-center border-b" aria-label="Settings">
        {tab('about', 'About')}
        {tab('shortcuts', 'Keyboard shortcuts')}
        <Link
          to="/"
          className="turbobook-icon-button mr-2 ml-auto"
          aria-label="Close settings page"
          // Without a page to go back to (the URL was opened directly), the link leads to the first page.
          onClick={(event) => {
            if (!from) return;
            event.preventDefault();
            void router.navigate({ href: from });
          }}
        >
          <CloseIcon />
        </Link>
      </nav>
      {/* A stop for the Tab key, so the arrow keys scroll a page that has nothing else to focus. */}
      <div
        className="min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-inset"
        tabIndex={0}
        data-testid="settings"
      >
        {children}
      </div>
    </>
  );
}
