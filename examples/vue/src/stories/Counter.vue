<script lang="ts">
/** A button that counts its clicks. */
export default {};
</script>

<script setup lang="ts">
import { ref } from 'vue';

const props = withDefaults(
  defineProps<{
    /** What the button says before the number */
    label?: string;
    /** The number it starts at */
    start?: number;
  }>(),
  { label: 'Count', start: 0 },
);
const count = ref(props.start);
</script>

<template>
  <button type="button" style="font: 14px system-ui; padding: 6px 12px" @click="count++">
    {{ props.label }}: {{ count }}
  </button>
</template>
