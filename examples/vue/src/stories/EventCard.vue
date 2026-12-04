<script lang="ts">
/** A card that announces an event. It takes one prop for every kind of control Storybook has. */
export default {};
</script>

<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    /** The name of the event */
    title: string;
    /** A line under the title */
    tagline?: string;
    /** Is the event open for registration? */
    published?: boolean;
    /** Shown instead of the button while the event is not published */
    draftNote?: string;
    /** How many seats are left */
    seats?: number;
    /** The average rating, out of five */
    rating?: number;
    /** The colour of the header and the button */
    accent?: string;
    /** When the event starts */
    starts?: Date | string;
    /** When the event ends */
    ends?: Date;
    /** Who is speaking */
    speaker?: { name: string; role: string; topics: string[] };
    /** Pictures for the header */
    images?: string[];
    /** How large the card is */
    size?: 'small' | 'medium' | 'large';
    /** How the text is aligned */
    align?: 'left' | 'center' | 'right';
    /** The days the event runs on */
    days?: ('mon' | 'tue' | 'wed' | 'thu' | 'fri')[];
    /** What the event offers */
    perks?: ('lunch' | 'parking' | 'recording')[];
    /** Where the event is held */
    venue?: 'Amsterdam' | 'Berlin' | 'Copenhagen' | 'Dublin' | 'Edinburgh' | 'Florence' | 'Online';
    /** The languages of the talks */
    languages?: ('en' | 'nl' | 'de' | 'fr')[];
    /** How many columns the details take */
    columns?: 1 | 2 | 3;
    /** The address of the event page, made from its title */
    slug?: string;
    /** The id in the database */
    id?: string;
    /** A note only the staff sees */
    staffNote?: string;
    /** Not for stories: set by the app shell */
    trackingKey?: string;
  }>(),
  {
    published: false,
    accent: '#5a4fcf',
    images: () => [],
    size: 'medium',
    align: 'left',
    days: () => [],
    perks: () => [],
    languages: () => [],
    columns: 2,
  },
);
const emit = defineEmits<{
  /** Called when the visitor registers */
  register: [];
}>();

const when = (value: Date | string | undefined) => {
  if (value === undefined) return 'not set';
  const date = new Date(value);
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC (${value instanceof Date ? 'a Date' : `a ${typeof value}`})`;
};

const details = computed((): [string, string][] => [
  ['Starts', when(props.starts)],
  ['Ends', when(props.ends)],
  ['Seats', props.seats === undefined ? 'not set' : String(props.seats)],
  ['Rating', props.rating === undefined ? 'not set' : `${props.rating} / 5`],
  ['Venue', props.venue ?? 'not set'],
  ['Days', props.days.join(', ') || 'none'],
  ['Perks', props.perks.join(', ') || 'none'],
  ['Languages', props.languages.join(', ') || 'none'],
  [
    'Speaker',
    props.speaker
      ? `${props.speaker.name}, ${props.speaker.role} (${props.speaker.topics.join(', ')})`
      : 'not set',
  ],
  ['Slug', props.slug ?? 'not set'],
  ['Id', props.id ?? 'not set'],
  ...(props.staffNote === undefined
    ? []
    : [['Staff note', props.staffNote] satisfies [string, string]]),
]);
const fontSize = { small: 12, medium: 14, large: 16 };
const width = { small: 320, medium: 440, large: 560 };
</script>

<template>
  <article
    :style="{
      font: `${fontSize[props.size]}px/1.5 system-ui`,
      width: `${width[props.size]}px`,
      border: '1px solid #d0d7de',
      borderRadius: '8px',
      overflow: 'hidden',
      textAlign: props.align,
      color: '#1f2328',
      background: '#fff',
    }"
  >
    <header :style="{ background: props.accent, color: '#fff', padding: '12px 16px' }">
      <h3 style="margin: 0; font-size: 1.3em">{{ props.title }}</h3>
      <p v-if="props.tagline" style="margin: 0; opacity: 0.9; white-space: pre-line">
        {{ props.tagline }}
      </p>
    </header>
    <div v-if="props.images.length > 0" style="display: flex; gap: 4px; padding: 8px 16px 0">
      <img
        v-for="url in props.images"
        :key="url"
        :src="url"
        alt=""
        style="height: 48px; border-radius: 4px"
      />
    </div>
    <dl
      :style="{
        display: 'grid',
        gridTemplateColumns: `repeat(${props.columns}, 1fr)`,
        gap: '6px 16px',
        margin: 0,
        padding: '12px 16px',
      }"
    >
      <div v-for="[name, value] in details" :key="name">
        <dt style="font-size: 0.8em; opacity: 0.6">{{ name }}</dt>
        <dd style="margin: 0" :data-detail="name">{{ value }}</dd>
      </div>
    </dl>
    <footer style="padding: 0 16px 12px">
      <button
        v-if="props.published"
        type="button"
        :style="{
          font: 'inherit',
          background: props.accent,
          color: '#fff',
          border: 0,
          borderRadius: '999px',
          padding: '6px 16px',
          cursor: 'pointer',
        }"
        @click="emit('register')"
      >
        Register
      </button>
      <em v-else>{{ props.draftNote ?? 'Not published yet' }}</em>
    </footer>
  </article>
</template>
