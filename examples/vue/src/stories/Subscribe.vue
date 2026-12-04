<script lang="ts">
/** A form that takes an email address, and says so when it was sent. It opens with the draft it saved. */
export default {};
</script>

<script setup lang="ts">
import { ref } from 'vue';

import { DRAFT } from './subscribe.ts';

const props = withDefaults(
  defineProps<{
    /** What the button says */
    label?: string;
  }>(),
  { label: 'Subscribe' },
);
const emit = defineEmits<{
  /** Called with the address once the form was sent */
  subscribe: [email: string];
}>();

const email = ref(localStorage.getItem(DRAFT) ?? '');
const state = ref<'open' | 'sending' | 'sent'>('open');
const problem = ref('');

const type = (event: Event) => {
  email.value = (event.target as HTMLInputElement).value;
  localStorage.setItem(DRAFT, email.value);
};
const submit = () => {
  if (!/^\S+@\S+\.\S+$/.test(email.value)) return void (problem.value = 'Enter an email address.');
  problem.value = '';
  state.value = 'sending';
  // As a request to a server would: the answer comes a moment later.
  setTimeout(() => {
    state.value = 'sent';
    emit('subscribe', email.value);
  }, 150);
};
</script>

<template>
  <form
    aria-label="Newsletter"
    novalidate
    style="font: 14px system-ui; display: grid; gap: 12px; justify-items: start"
    @submit.prevent="submit"
  >
    <label>Email <input :value="email" @input="type" /></label>
    <button type="submit" :disabled="state === 'sending'">{{ props.label }}</button>
    <p v-if="problem" role="alert" style="margin: 0; color: #c23400">{{ problem }}</p>
    <p v-if="state === 'sent'" role="status" style="margin: 0">
      Thanks! A confirmation is on its way to {{ email }}.
    </p>
  </form>
</template>
