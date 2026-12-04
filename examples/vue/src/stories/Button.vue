<script lang="ts">
/** Primary UI component for user interaction */
export default {};
</script>

<script setup lang="ts">
import './button.css';

const props = withDefaults(
  defineProps<{
    /** Is this the principal call to action on the page? */
    primary?: boolean;
    /** What background color to use */
    backgroundColor?: string;
    /** How large should the button be? */
    size?: 'small' | 'medium' | 'large';
    /** Button contents */
    label: string;
  }>(),
  { primary: false, size: 'medium' },
);

const emit = defineEmits<{
  /** Optional click handler */
  click: [];
}>();
</script>

<template>
  <button
    type="button"
    :class="[
      'storybook-button',
      `storybook-button--${props.size}`,
      props.primary ? 'storybook-button--primary' : 'storybook-button--secondary',
    ]"
    :style="{ backgroundColor: props.backgroundColor }"
    @click="emit('click')"
  >
    {{ props.label }}
  </button>
</template>
