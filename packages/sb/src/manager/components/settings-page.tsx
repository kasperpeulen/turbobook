import { CloseIcon } from '@storybook/icons';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';

/** The frame of a settings page: its tabs, and the way back to the page it was opened from. */
export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  const { search, state } = useLocation();
  const navigate = useNavigate();
  const tab = (page: string, label: string) => (
    <NavLink to={{ pathname: `/settings/${page}`, search }} state={state} className="sb-tab" replace>
      {label}
    </NavLink>
  );
  return (
    <>
      <title>{`${title} ⋅ Storybook`}</title>
      <nav className="border-border flex h-10 shrink-0 items-center border-b" aria-label="Settings">
        {tab('about', 'About')}
        {tab('shortcuts', 'Keyboard shortcuts')}
        <Link
          to="/"
          className="sb-icon-button mr-2 ml-auto"
          aria-label="Close settings page"
          // Without a page to go back to (the URL was opened directly), the link leads to the first page.
          onClick={(event) => {
            if (!state?.from) return;
            event.preventDefault();
            navigate(state.from);
          }}
        >
          <CloseIcon />
        </Link>
      </nav>
      <div className="min-h-0 flex-1 overflow-auto" data-testid="settings">
        {children}
      </div>
    </>
  );
}
