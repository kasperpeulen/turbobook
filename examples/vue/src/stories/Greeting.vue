<script lang="ts">
/** A greeting that can be edited, and a counter that only the component knows. */
export default {};
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /** The word before the name */
    greeting?: string;
    /** Who is greeted */
    name: string;
  }>(),
  { greeting: 'Hi' },
);
const emit = defineEmits<{
  /** Called with the new name while it is typed */
  rename: [name: string];
}>();

const typed = ref(props.name);
// A name that is no text cannot be shown: the render fails, as it does in React, which cannot show an object as text.
const typedName = computed(() => {
  if (typeof typed.value !== 'string')
    throw new TypeError(`A name is text, and this is ${JSON.stringify(typed.value)}.`);
  return typed.value;
});
const clicks = ref(0);
// Another name from outside replaces what was typed.
watch(
  () => props.name,
  (name) => (typed.value = name),
);
const type = (event: Event) => {
  typed.value = (event.target as HTMLInputElement).value;
  emit('rename', typed.value);
};
</script>

<template>
  <form
    style="font: 14px system-ui; display: grid; gap: 12px; justify-items: start"
    @submit.prevent
  >
    <p style="margin: 0; font-size: 20px; font-weight: 700">{{ greeting }}, {{ typedName }}!</p>
    <label>Name <input :value="typed" @input="type" /></label>
    <button type="button" @click="clicks++">Clicked {{ clicks }} times</button>
  </form>
</template>
