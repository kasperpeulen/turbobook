import preview from '../../../../../.turbobook/preview.tsx';
import React, { useState } from 'react';

import { styled } from 'storybook/theming/emotion';

import { ToggleButton } from './ToggleButton.tsx';

const meta = preview.meta({
  title: 'ToggleButton',
  component: ToggleButton,
  tags: ['autodocs'],
  args: { ariaLabel: false, children: 'Click me' },
});

const Stack = styled.div({ display: 'flex', flexDirection: 'column', gap: '1rem' });

const Row = styled.div({ display: 'flex', alignItems: 'center', gap: '1rem' });

export const Base = meta.story({
  args: { pressed: false },
  render: ({ pressed, ...args }) => {
    const [isPressed, setIsPressed] = useState(pressed);
    const handleOnClick = () => setIsPressed((prev) => !prev);

    return <ToggleButton {...args} pressed={isPressed} onClick={handleOnClick} />;
  },
});

export const Pressed = meta.story({
  args: { pressed: true },
  render: ({ pressed, ...args }) => {
    const [isPressed, setIsPressed] = useState(pressed);
    const handleOnClick = () => setIsPressed((prev) => !prev);

    return <ToggleButton {...args} pressed={isPressed} onClick={handleOnClick} />;
  },
});

export const Variants = meta.story({
  args: { pressed: false },
  render: (args) => {
    return (
      <Stack>
        <Row>Unpressed</Row>
        <Row>
          <ToggleButton {...args} pressed={false} variant="solid" />
          <ToggleButton {...args} pressed={false} variant="outline" />
          <ToggleButton {...args} pressed={false} variant="ghost" />
        </Row>
        <Row>Pressed</Row>
        <Row>
          <ToggleButton {...args} pressed={true} variant="solid" />
          <ToggleButton {...args} pressed={true} variant="outline" />
          <ToggleButton {...args} pressed={true} variant="ghost" />
        </Row>
      </Stack>
    );
  },
});

export const Sizes = meta.story({
  args: { pressed: false, variant: 'solid' },
  render: ({ ...args }) => (
    <Row>
      <ToggleButton {...args} size="medium" />
      <ToggleButton {...args} size="small" />
    </Row>
  ),
});

export const Disabled = meta.story({
  args: { disabled: true, pressed: false },
  render: (args) => {
    return (
      <Stack>
        <Row>Unpressed</Row>
        <Row>
          <ToggleButton {...args} pressed={false} variant="solid" />
          <ToggleButton {...args} pressed={false} variant="outline" />
          <ToggleButton {...args} pressed={false} variant="ghost" />
        </Row>
        <Row>Pressed</Row>
        <Row>
          <ToggleButton {...args} pressed={true} variant="solid" />
          <ToggleButton {...args} pressed={true} variant="outline" />
          <ToggleButton {...args} pressed={true} variant="ghost" />
        </Row>
      </Stack>
    );
  },
});
