import { OutlineIcon } from '@storybook/icons';
import { defineManagerAddon } from 'turbobook/manager';

export default defineManagerAddon({
  // A tool without items is a switch. The story reads its value as the global `outline`.
  tools: [{ name: 'outline', reader: 'story', title: 'Outline', icon: OutlineIcon }],
});
