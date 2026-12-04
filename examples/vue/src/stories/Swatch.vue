<script lang="ts">
/** A block of one color with its name. The docs page of this component has 24 stories: a page of many frames. */
export default {};
</script>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    /** The color the swatch shows */
    color: string;
    /** The name printed under the swatch */
    name: string;
    /** How tall the swatch is, in pixels */
    height?: number;
  }>(),
  { height: 48 },
);
</script>

<template>
  <figure style="margin: 0; font: 14px system-ui; width: 220px">
    <div :style="{ background: props.color, height: `${props.height}px`, borderRadius: '6px' }" />
    <figcaption style="margin-top: 6px">
      {{ props.name }} <code>{{ props.color }}</code>
    </figcaption>
  </figure>
</template>
