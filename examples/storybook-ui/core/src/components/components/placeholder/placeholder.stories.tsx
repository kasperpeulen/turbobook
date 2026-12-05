import preview from '../../../../../.turbobook/preview.tsx';
import React, { Fragment } from 'react';

import { Link } from '../typography/link/link.tsx';
import { Placeholder } from './placeholder.tsx';

const meta = preview.meta({
  component: Placeholder,
});

export const SingleChild = meta.story(() => (
  <Placeholder>This is a placeholder with single child, it's bolded</Placeholder>
));
export const TwoChildren = meta.story(() => (
  <Placeholder>
    <Fragment key="title">This has two children, the first bold</Fragment>
    <Fragment key="desc">
      The second normal weight. Here's a&nbsp;
      <Link href="https://storybook.js.org" secondary cancel={false}>
        link
      </Link>
    </Fragment>
  </Placeholder>
));
