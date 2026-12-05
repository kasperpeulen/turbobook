import preview from '../../../../../.turbobook/preview.tsx';
import React from 'react';

import { Channel, type Listener } from 'storybook/internal/channels';
import type { TestProviderStateByProviderId } from 'storybook/internal/types';
import {
  type Addon_Collection,
  type Addon_TestProviderType,
  Addon_TypesEnum,
} from 'storybook/internal/types';

import { ManagerContext } from 'storybook/manager-api';
import { expect, fireEvent, fn, waitFor } from 'storybook/test';
import { styled } from 'storybook/theming/emotion';

import { internal_fullTestProviderStore } from '../../manager-stores.mock.ts';
import { TestingWidget } from './TestingWidget.tsx';

const Wrapper = styled.div(({ theme }) => ({
  maxWidth: 250,
  '--card-box-shadow': `0 1px 2px 0 rgba(0, 0, 0, 0.05), 0px -5px 20px 10px ${theme.background.app}`,
}));

const TestProvider = styled.div({
  padding: 8,
  fontSize: 12,
});

const registeredTestProviders: Addon_Collection<Addon_TestProviderType> = {
  'component-tests': {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'component-tests',
    render: () => <TestProvider>Component tests</TestProvider>,
  },
  'visual-tests': {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'visual-tests',
    render: () => <TestProvider>Visual tests</TestProvider>,
  },
  linting: {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    id: 'linting',
    render: () => <TestProvider>Linting</TestProvider>,
  },
};

const testProviderStates: TestProviderStateByProviderId = {
  'component-tests': 'test-provider-state:pending',
  'visual-tests': 'test-provider-state:pending',
  linting: 'test-provider-state:pending',
};

const channel = new Channel({});
const managerContext: any = {
  api: {
    on: (eventName: string, listener: Listener) => {
      return channel.on(eventName, listener);
    },
    off: (eventName: string, listener: Listener) => channel.off(eventName, listener),
    runTestProvider: fn().mockName('api::runTestProvider'),
    cancelTestProvider: fn().mockName('api::cancelTestProvider'),
    updateTestProviderState: fn().mockName('api::updateTestProviderState'),
  },
};

const meta = preview.meta({
  component: TestingWidget,
  title: 'Sidebar/TestingWidget',
  args: {
    registeredTestProviders,
    testProviderStates,
    hasStatuses: false,
    clearStatuses: fn(),
    onRunAll: fn(),
    errorCount: 0,
    errorsActive: false,
    setErrorsActive: fn(),
    warningCount: 0,
    warningsActive: false,
    setWarningsActive: fn(),
    successCount: 0,
  },
  decorators: [
    (StoryFn) => (
      <ManagerContext.Provider value={managerContext}>
        <Wrapper>
          <StoryFn />
        </Wrapper>
      </ManagerContext.Provider>
    ),
  ],
});

export const Default = meta.story();

export const Expanded = meta.story({
  play: async ({ canvas }) => {
    const button = await canvas.findByRole('button', { name: /Expand/ });
    await fireEvent.click(button);
    await new Promise((resolve) => setTimeout(resolve, 500));
  },
});

export const Statuses = meta.story({
  args: {
    hasStatuses: true,
    errorCount: 14,
    warningCount: 42,
  },
  play: Expanded.play,
});

export const PassingStatuses = meta.story({
  args: {
    hasStatuses: true,
  },
  play: Expanded.play,
});

export const ErrorsActive = meta.story({
  args: {
    ...Statuses.input.args,
    errorsActive: true,
  },
  play: Expanded.play,
});

export const WarningsActive = meta.story({
  args: {
    ...Statuses.input.args,
    warningsActive: true,
  },
  play: Expanded.play,
});

export const BothActive = meta.story({
  args: {
    ...Statuses.input.args,
    errorsActive: true,
    warningsActive: true,
  },
  play: Expanded.play,
});

export const CollapsedStatuses = meta.story({
  args: Statuses.input.args,
});

export const Running = meta.story({
  args: {
    testProviderStates: {
      ...testProviderStates,
      'component-tests': 'test-provider-state:running',
    },
  },
  play: Expanded.play,
});

export const RunningWithErrors = meta.story({
  args: {
    ...Statuses.input.args,
    ...Running.input.args,
  },
  play: Expanded.play,
});

export const CollapsedRunning = meta.story({
  args: Running.input.args,
});

export const CollapsedRunningWithErrors = meta.story({
  args: {
    ...RunningWithErrors.input.args,
  },
});

export const Crashed = meta.story({
  args: {
    testProviderStates: {
      ...testProviderStates,
      'component-tests': 'test-provider-state:crashed',
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const collapse = () => canvasElement.querySelector('[data-testid="collapse"]');
    await waitFor(() => expect(collapse()).not.toHaveAttribute('inert'));
    const button = await canvas.findByRole('button', { name: /Collapse testing module/ });
    await fireEvent.click(button);
    await waitFor(() => expect(collapse()).toHaveAttribute('inert'));
    await new Promise((resolve) => setTimeout(resolve, 600));
    await expect(collapse()).toHaveAttribute('inert');
  },
});

export const SettingsUpdated = meta.story({
  play: async (playContext) => {
    await Expanded.play!(playContext);
    const testingModule = document.getElementById('storybook-testing-module');
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('false'));
    internal_fullTestProviderStore.settingsChanged();
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('true'));
    await waitFor(() => expect(testingModule!.dataset.updated).toBe('false'));
  },
});

export const NoTestProvider = meta.story({
  args: {
    registeredTestProviders: {},
  },
});

export const NoTestProviderWithStatuses = meta.story({
  args: {
    ...Statuses.input.args,
    registeredTestProviders: {},
  },
});
