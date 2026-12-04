import { Fragment, useState } from 'react';
import { api, Button, read, useParams, useSuspenseQuery, type LoaderArgs } from 'turbobook/manager';

import type server from './api.ts';

import './panel.css';

const file = (storyId: string) =>
  read(api<typeof server>().file[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  context.queryClient.fetchQuery(file(params.storyId));

/** Where a story comes from. The classes are Tailwind's, compiled when the manager is linked. */
export default function FilePanel() {
  const { storyId } = useParams();
  const { path, rows } = useSuspenseQuery(file(storyId)).data;
  const [copied, setCopied] = useState(false);

  return (
    <div className="outside-file px-5 py-3 text-[13px]" data-testid="file">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 max-md:grid-cols-1">
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-mono text-[12px] tabular-nums">{value}</dd>
          </Fragment>
        ))}
      </dl>
      <Button
        variant="outline"
        size="xs"
        className="mt-3 tracking-wide"
        onClick={() => {
          void navigator.clipboard?.writeText(path).catch(() => {});
          setCopied(true);
        }}
      >
        {copied ? 'Copied' : 'Copy path'}
      </Button>
    </div>
  );
}
