// What `turbobook/preview` is on this side: a story that changes its own args or globals, or shows another
// story, says so on Storybook's channel.
import { addons } from 'storybook/preview-api';

const emit = (event: string, payload: object) => addons.getChannel().emit(event, payload);
const current = () =>
  (globalThis as any).__STORYBOOK_PREVIEW__?.currentSelection?.storyId as string | undefined;

export const updateArgs = (updatedArgs: Record<string, unknown>) =>
  emit('updateStoryArgs', { storyId: current(), updatedArgs });
export const updateGlobals = (globals: Record<string, unknown>) =>
  emit('updateGlobals', { globals });
export const showStory = (storyId: string) => emit('selectStory', { storyId });
