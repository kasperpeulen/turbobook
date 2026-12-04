<script lang="ts">
/** A message whose details open when they are asked for. */
export default {};
</script>

<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{
    /** What the notice says */
    title?: string;
    /** Writes the details in a grey that is too light to read */
    quiet?: boolean;
    /** Puts the details on a background that fades from dark to light */
    faded?: boolean;
  }>(),
  { title: 'Your trial ends in 3 days', quiet: false, faded: false },
);
const open = ref(false);
</script>

<template>
  <section
    aria-label="Notice"
    style="
      font: 14px system-ui;
      max-width: 360px;
      padding: 16px;
      border: 1px solid #c9ced3;
      border-radius: 8px;
      background: #fff;
      color: #1f2328;
    "
  >
    <h2 style="margin: 0 0 8px; font-size: 16px">{{ props.title }}</h2>
    <button type="button" :aria-expanded="open" @click="open = !open">Details</button>
    <p
      v-if="open"
      :style="{
        margin: '12px 0 0',
        padding: props.faded ? '8px' : '0',
        color: props.quiet ? '#b8bcc0' : props.faded ? '#fff' : 'inherit',
        background: props.faded ? 'linear-gradient(90deg, #1f2328, #e6e8ea)' : undefined,
      }"
    >
      After that, your projects can be read and not changed, until you choose a plan.
    </p>
  </section>
</template>
