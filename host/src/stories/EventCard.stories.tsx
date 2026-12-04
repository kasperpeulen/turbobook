import { fn } from 'turbobook/test';

import preview from '../../.turbobook/preview';
import { EventCard } from './EventCard';

// One arg for every control Storybook has, and every way a row can be arranged: sections, a row
// that depends on another arg or on a global, a control that is switched off, read-only or hidden.
const meta = preview.meta({
  title: 'Example/EventCard',
  component: EventCard,
  argTypes: {
    tagline: { control: { type: 'text', maxLength: 60 } },
    draftNote: { if: { arg: 'published', truthy: false } },
    staffNote: { if: { global: 'audience', eq: 'staff' } },
    seats: {
      control: { type: 'number', min: 0, max: 500, step: 10 },
      table: { category: 'Numbers' },
    },
    rating: {
      control: { type: 'range', min: 0, max: 5, step: 0.5 },
      table: { category: 'Numbers' },
    },
    columns: { control: { type: 'range', min: 1, max: 3 }, table: { category: 'Numbers' } },
    accent: {
      control: { type: 'color', presetColors: ['#5a4fcf', '#0f766e', '#b45309', '#be123c'] },
      table: { category: 'Appearance' },
    },
    size: { control: 'radio', table: { category: 'Appearance', subcategory: 'Layout' } },
    align: { control: 'inline-radio', table: { category: 'Appearance', subcategory: 'Layout' } },
    starts: { control: 'date', table: { category: 'Schedule' } },
    ends: { table: { category: 'Schedule' } },
    days: {
      control: 'check',
      options: ['mon', 'tue', 'wed', 'thu', 'fri'],
      table: { category: 'Schedule' },
    },
    perks: {
      control: {
        type: 'inline-check',
        labels: { lunch: 'Lunch', parking: 'Parking', recording: 'A recording' },
      },
      options: ['lunch', 'parking', 'recording'],
    },
    venue: { control: 'select' },
    languages: {
      control: {
        type: 'multi-select',
        labels: { en: 'English', nl: 'Dutch', de: 'German', fr: 'French' },
      },
      options: ['en', 'nl', 'de', 'fr'],
    },
    images: { control: { type: 'file', accept: 'image/*' } },
    slug: { table: { readonly: true } },
    id: { control: false },
    trackingKey: { table: { disable: true } },
  },
  args: { title: 'React Summit', onRegister: fn() },
});

/** Every control with a value. */
export const Filled = meta.story({
  args: {
    tagline: 'Three days of talks\nand workshops',
    published: true,
    draftNote: 'Registration opens in January',
    seats: 120,
    rating: 4.5,
    columns: 2,
    accent: '#5a4fcf',
    size: 'medium',
    align: 'left',
    starts: '2027-06-09T09:00:00.000Z',
    days: ['wed', 'thu'],
    perks: ['lunch', 'recording'],
    venue: 'Amsterdam',
    languages: ['en', 'nl'],
    speaker: { name: 'Jane Doe', role: 'Engineer', topics: ['React', 'Vite'] },
    slug: 'react-summit',
    id: 'evt_42',
    staffNote: 'Speakers arrive at eight',
  },
});

/** Every control before it has a value. */
export const Unset = meta.story();
