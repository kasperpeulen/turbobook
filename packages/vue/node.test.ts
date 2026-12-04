// What the Vue renderer's half in Node reads of a single-file component: its props, its events as the
// listener props a story writes, and its description. And that it sees a component that changed.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { onTestFinished, test } from 'vitest';

import vue from './node.ts';

const component = (props: string) => `<script lang="ts">
/** A button */
export default {};
</script>
<script setup lang="ts">
withDefaults(defineProps<{ ${props} }>(), { size: 'medium' });
defineEmits<{ click: [id: number] }>();
</script>
<template><button /></template>
`;

test(
  'props, events and the description of a .vue file, and a change to it',
  { timeout: 30_000 },
  async () => {
    // Inside this package, where the checker finds Vue's types: the macros of `<script setup>` are typed by them.
    const cache = path.join(import.meta.dirname, 'node_modules/.cache');
    mkdirSync(cache, { recursive: true });
    const root = mkdtempSync(path.join(cache, 'test-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const file = path.join(root, 'Button.vue');
    writeFileSync(
      file,
      component(
        `/** Its text */ label: string; size?: 'small' | 'medium' | 'large'; primary?: boolean`,
      ),
    );

    const { description, props } = await vue.component(file, 'default', root);
    assert.equal(description, 'A button');
    assert.deepEqual(
      // The checker lists the members of a union in its own order.
      props.map(({ name, kind, options, required, defaultValue }) => ({
        name,
        kind,
        options: options?.toSorted(),
        required,
        defaultValue,
      })),
      [
        {
          name: 'label',
          kind: 'string',
          options: undefined,
          required: true,
          defaultValue: undefined,
        },
        {
          name: 'size',
          kind: 'enum',
          options: ['large', 'medium', 'small'],
          required: false,
          defaultValue: '"medium"',
        },
        {
          name: 'primary',
          kind: 'boolean',
          options: undefined,
          required: false,
          defaultValue: undefined,
        },
        {
          name: 'onClick',
          kind: 'function',
          options: undefined,
          required: false,
          defaultValue: undefined,
        },
      ],
    );
    assert.equal(props.find((prop) => prop.name === 'onClick')?.type, '(id: number) => void');

    writeFileSync(
      file,
      component(`label: string; size?: 'small' | 'medium' | 'large'; count?: number`),
    );
    // A file system keeps a time to the second or worse: the change is a second later.
    utimesSync(file, new Date(), new Date(Date.now() + 1000));
    assert.deepEqual(
      (await vue.component(file, 'default', root)).props.map((prop) => prop.name),
      ['label', 'size', 'count', 'onClick'],
    );
  },
);

test(
  'a component made after the first question, and one outside the folder, are read again when they change',
  { timeout: 30_000 },
  async () => {
    const cache = path.join(import.meta.dirname, 'node_modules/.cache');
    mkdirSync(cache, { recursive: true });
    const base = mkdtempSync(path.join(cache, 'test-'));
    onTestFinished(() => rmSync(base, { recursive: true, force: true }));
    const root = path.join(base, 'app');
    mkdirSync(root);
    writeFileSync(path.join(root, 'First.vue'), component('label: string'));
    await vue.component(path.join(root, 'First.vue'), 'default', root);

    for (const file of [path.join(root, 'Later.vue'), path.join(base, 'Outside.vue')]) {
      writeFileSync(file, component('label: string'));
      assert.deepEqual(
        (await vue.component(file, 'default', root)).props.map((prop) => prop.name),
        ['label', 'onClick'],
      );
      writeFileSync(file, component('label: string; count?: number'));
      utimesSync(file, new Date(), new Date(Date.now() + 1000));
      assert.deepEqual(
        (await vue.component(file, 'default', root)).props.map((prop) => prop.name),
        ['label', 'count', 'onClick'],
      );
    }
  },
);
