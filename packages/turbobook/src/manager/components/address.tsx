// The address bar: where the app is that the open story is a page of, and a field to go elsewhere
// in it. A story says that it is at an address by its fact `core/address`, which only a whole app
// has: a story of a component has no bar, and nothing here knows which renderer it was.
//
// Going elsewhere is a navigation the manager does not mark (`shared/navigate.ts`), so it is the
// app's to follow, as a link in it is. The story goes on, with its database and who is logged in:
// "Reload story" is the way back to its start, and the arg `url` in Controls is what it starts with.
import { GlobeIcon } from '@storybook/icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { reports, type StoryId } from '../../shared/contracts.ts';
import { story as storyOf } from '../read.ts';
import { useReport } from '../reports.ts';

/** What was typed, as an address in the app: `growers` is `/growers`, and of a whole URL it is what comes after the host. */
export const addressOf = (typed: string): string => {
  const text = typed.trim();
  // Read as the browser reads it, so nothing in it can mean something else to `location` later on.
  const url = URL.parse(/^https?:\/\//i.test(text) ? text : `http://app/${text}`);
  // Two slashes at the start would be another host.
  return url ? `/${`${url.pathname}${url.search}${url.hash}`.replace(/^\/+/, '')}` : '/';
};

/** How long an address that was asked for stays in the bar without a word of the app, which can also stay where it is. */
const ASKED_MS = 3000;

export function Address({ storyId }: { storyId: StoryId }) {
  const { data: story, isError } = useQuery(storyOf(storyId));
  const phase = useReport(reports.render, storyId)?.phase;
  const said = useReport(reports.address, storyId);
  // Until a story is on the page, the one before it is: its address stays. The first is what the server knows.
  const [held, setHeld] = useState(story?.address);
  const address = phase === undefined || phase === 'loading' ? held : said?.url;
  if (address !== held) setHeld(address);
  // An address that was asked for stays in the field until the app says where it went.
  const [asked, setAsked] = useState<{ url: string; from: typeof said }>();
  // There is no such story: the app of the last one is out of sight.
  if (address === undefined || isError) return null;
  return (
    <AddressView
      address={asked && asked.from === said ? asked.url : address}
      onGo={(url) => {
        const asking = { url, from: said };
        setAsked(asking);
        setTimeout(() => setAsked((now) => (now === asking ? undefined : now)), ASKED_MS);
        document
          .querySelector<HTMLIFrameElement>('.turbobook-canvas iframe')
          ?.contentWindow?.location.assign(url);
      }}
    />
  );
}

/** The bar as it looks. What is typed is not the address before Enter; Escape, and leaving the field, put the address back. */
export function AddressView({
  address,
  onGo,
}: {
  address: string;
  onGo: (address: string) => void;
}) {
  const [typed, setTyped] = useState<string>();
  return (
    <form
      className="turbobook-address"
      onSubmit={(event) => {
        event.preventDefault();
        onGo(addressOf(typed ?? address));
        event.currentTarget.querySelector('input')!.blur();
      }}
    >
      <label>
        <span>
          <GlobeIcon aria-hidden="true" />
          <input
            aria-label="Address in the app"
            type="text"
            dir="ltr"
            inputMode="url"
            enterKeyHint="go"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={typed ?? address}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => setTyped(event.currentTarget.value)}
            onBlur={() => setTyped(undefined)}
            onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
          />
        </span>
      </label>
    </form>
  );
}
