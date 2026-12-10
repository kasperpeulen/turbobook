import { CloseIcon } from '@storybook/icons';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';

import type { Brand } from '../addon.ts';
import { useBrand } from '../context.tsx';
import { closeDrawer } from '../layout.ts';
import { Tool } from './tool.tsx';

/** The pink of the mark. It is Storybook's pink: Turbobook is Storybook rebuilt, and should read as its kin. */
const PINK = '#FF4785';

/** The drawing of the mark, on a square of 40: a book's cover with a bolt on it. */
const MARK = `<rect x="4" y="2" width="32" height="36" rx="7" fill="${PINK}"/><path d="M23.1 7 13 21.6h6.3L17.2 33 28 17.6h-6.6z" fill="#fff"/>`;

/** The mark as a file of its own, for the tab's icon. */
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${MARK}</svg>`;

/** Turbobook's mark. */
export const Mark = ({ className = 'h-full' }: { className?: string }) => (
  <svg
    viewBox="0 0 40 40"
    className={`${className} w-auto shrink-0`}
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: MARK }}
  />
);

/** Turbobook's logo: the mark and the name. `size` is its height in pixels. The name takes the colour of the text around it. */
export const Logo = ({ size = 22 }: { size?: number }) => (
  <span
    role="img"
    aria-label="Turbobook"
    className="inline-flex shrink-0 items-center font-bold"
    style={{
      height: size,
      gap: size * 0.24,
      fontSize: size * 0.86,
      lineHeight: 1,
      letterSpacing: '-0.015em',
    }}
  >
    <Mark />
    <span aria-hidden="true">Turbobook</span>
  </span>
);

const LINK = 'focus-visible:ring-ring rounded-sm outline-none focus-visible:ring-2';

/**
 * The project's brand (`defineManager({ brand })`), as Storybook draws one: its image, whose text is
 * its title; its title alone, as text; or Turbobook's logo. It leads to `url`, or to the manager's home.
 */
function ProjectBrand({ brand }: { brand?: Brand }) {
  const mark = brand?.image ? (
    <img
      src={brand.image}
      alt={brand.title ?? ''}
      className="block h-auto min-h-[22px] w-auto max-h-[40px] max-w-[150px]"
    />
  ) : brand?.title ? (
    <span className="text-[17px] font-bold">{brand.title}</span>
  ) : (
    <Logo />
  );
  // Storybook's `'./'` is the manager's home, as no `url` is.
  if (!brand?.url || brand.url === './')
    return (
      <Link to="/" className={LINK}>
        {mark}
      </Link>
    );
  return (
    // A link elsewhere opens in a new tab, as Storybook's does.
    <a
      href={brand.url}
      target={brand.target ?? '_blank'}
      rel={(brand.target ?? '_blank') === '_blank' ? 'noreferrer' : undefined}
      className={LINK}
    >
      {mark}
    </a>
  );
}

/** The top of the sidebar: the brand, and `children`, the buttons at its right. */
export function Brand({ children }: { children?: ReactNode }) {
  return (
    <div className="flex h-[74px] shrink-0 items-center gap-1 pr-3 pl-5">
      <ProjectBrand brand={useBrand()} />
      <div className="ml-auto flex items-center gap-1">
        {children}
        {/* On a narrow screen the sidebar is a drawer, and this closes it. */}
        <Tool label="Close navigation menu" className="wide:hidden">
          <button type="button" onClick={closeDrawer}>
            <CloseIcon />
          </button>
        </Tool>
      </div>
    </div>
  );
}
