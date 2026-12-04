// What `turbobook/preview` is on this side: a story that shows another story says so on Storybook's channel.
import { addons } from 'storybook/preview-api';

const emit = (event: string, payload: object) => addons.getChannel().emit(event, payload);

export const showStory = (storyId: string) => emit('selectStory', { storyId });
