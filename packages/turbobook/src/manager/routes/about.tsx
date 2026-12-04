import { DocumentIcon, GithubIcon } from '@storybook/icons';

import { version } from '../../../package.json';
import { Logo } from '../components/brand.tsx';
import { SettingsPage } from '../components/settings-page.tsx';

const button =
  'border-border bg-muted hover:bg-accent text-foreground flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-bold no-underline';

export default function About() {
  return (
    <SettingsPage title="About">
      <div className="mx-auto flex max-w-[600px] flex-col items-center px-5 pt-10 pb-12 text-center">
        <div className="mb-8">
          <Logo size={48} />
        </div>
        <div className="border-border w-full max-w-[400px] rounded-md border p-5 text-left">
          <strong className="block">You are on Turbobook {version}</strong>
          <p className="mt-3 mb-0 leading-5">
            Turbobook is a prototype: Storybook rebuilt from scratch. It is not published, so there
            is no newer version to upgrade to.
          </p>
        </div>
        <div className="mt-6 flex gap-4">
          <a className={button} href="https://github.com/kasperpeulen/turbobook">
            <GithubIcon />
            GitHub
          </a>
          <a className={button} href="https://github.com/kasperpeulen/turbobook#readme">
            <DocumentIcon />
            Documentation
          </a>
        </div>
        <p className="text-muted-foreground mt-6">
          Open source software maintained by{' '}
          <a className="text-foreground font-bold no-underline" href="https://www.chromatic.com/">
            Chromatic
          </a>{' '}
          and the{' '}
          <a
            className="text-foreground font-bold no-underline"
            href="https://github.com/storybookjs/storybook/graphs/contributors"
          >
            Storybook Community
          </a>
        </p>
      </div>
    </SettingsPage>
  );
}
