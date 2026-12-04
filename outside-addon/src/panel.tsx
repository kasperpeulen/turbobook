import { Fragment, useState } from 'react';
import { Button, useLoaderData } from 'sb/manager';

import './panel.css';
import type { FileData } from './panel.loader.ts';

/** Where a story comes from. The classes are Tailwind's, compiled when the manager is linked. */
export default function FilePanel() {
  const { path, rows } = useLoaderData() as FileData;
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
