import preview from '../../../../../.turbobook/preview.tsx';

import { keyframes, styled } from 'storybook/theming/emotion';

import { Optional } from './Optional.tsx';

const resize = keyframes`
  to {
    width: 150px;
  }
`;

const Resizing = styled.div({
  display: 'inline-flex',
  justifyContent: 'space-between',
  width: '250px',
  animation: `${resize} 3s ease-in-out infinite alternate`,
  border: '1px solid silver',
});

const meta = preview.meta({
  title: 'Optional',
  component: Optional,
  decorators: [
    (Story) => (
      <Resizing>
        <Story />
        <div style={{ display: 'inline-block', whiteSpace: 'nowrap' }}>Other stuff</div>
      </Resizing>
    ),
  ],
});

export const Default = meta.story({
  args: {
    content: (
      <div style={{ display: 'inline-block', whiteSpace: 'nowrap', background: 'papayawhip' }}>
        Optional content
      </div>
    ),
  },
});

export const Fallback = meta.story({
  args: {
    content: (
      <div style={{ display: 'inline-block', whiteSpace: 'nowrap', background: 'papayawhip' }}>
        Optional content
      </div>
    ),
    fallback: (
      <div style={{ display: 'inline-block', whiteSpace: 'nowrap', background: 'palevioletred' }}>
        Fallback
      </div>
    ),
  },
});
