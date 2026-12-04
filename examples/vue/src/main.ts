import { createApp, h, version } from 'vue';

import Page from './stories/Page.vue';

createApp({
  render: () => [
    h(Page),
    h('p', { style: 'font: 14px system-ui; padding: 20px' }, [
      "This is the user's app, on Vue ",
      h('span', { 'data-testid': 'host-vue' }, version),
      '. Turbobook lives at ',
      h('a', { href: '/__turbobook/' }, '/__turbobook/'),
      '.',
    ]),
  ],
}).mount('#app');
