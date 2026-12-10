import { RulerIcon } from '@storybook/icons';
import { defineManagerAddon } from 'turbobook/manager';

export default defineManagerAddon({
  // A tool without items is a switch. The story page reads its value as the global `measureEnabled`.
  tools: [{ name: 'measureEnabled', reader: 'story', title: 'Measure', icon: RulerIcon }],
});
