import { expect, test } from 'vitest';

import { exampleOf, placeOf, stepsOf, type Part, type Subcomponent } from './subcomponents.ts';

const element = (
  name: string,
  parts: Part[] = [],
  more: Partial<Subcomponent> = {},
): Subcomponent => ({
  is: 'element',
  name,
  attributes: '',
  parts,
  ...more,
});
const many = (...parts: Part[]): Part => ({ is: 'many', parts });
const oneOf = (...parts: Part[]): Part => ({ is: 'oneOf', parts });
const optional = (...parts: Part[]): Part => ({ is: 'optional', parts });
const group = (...parts: Part[]): Part => ({ is: 'group', parts });

/** What can be done, by name. */
const said = (place: Subcomponent, names: string[]) => {
  const steps = stepsOf(place, names);
  return {
    fits: steps.fits,
    add: steps.add.map(({ name, index }) => `${name}@${index}`),
    remove: steps.held.map((held) => held.remove),
    swap: steps.held.map((held) => held.swap.map(({ name }) => name)),
  };
};

test('many of one: one more at the end, and any one out but the last', () => {
  const toggleGroup = element('ToggleGroup', [many(element('Item'))]);
  expect(said(toggleGroup, ['Item', 'Item'])).toEqual({
    fits: true,
    add: ['Item@2'],
    remove: [true, true],
    swap: [[], []],
  });
  expect(said(toggleGroup, ['Item']).remove).toEqual([false]);
  // Nothing is not many: it does not fit, and one more makes it fit.
  expect(said(toggleGroup, [])).toEqual({ fits: false, add: ['Item@0'], remove: [], swap: [] });
});

test('elements next to each other are each there once, in that order: nothing in, nothing out', () => {
  const tooltip = element('Tooltip', [element('Trigger'), element('Content')]);
  expect(said(tooltip, ['Trigger', 'Content'])).toEqual({
    fits: true,
    add: [],
    remove: [false, false],
    swap: [[], []],
  });
  expect(said(tooltip, ['Content', 'Trigger']).fits).toBe(false);
  // The one that is missing is put where it stands.
  expect(said(tooltip, ['Content']).add).toEqual(['Trigger@0']);
});

test('what may be left out is put in at its place, and taken out again', () => {
  const header = element('Header', [
    optional(element('Media')),
    element('Title'),
    element('Description'),
  ]);
  expect(said(header, ['Title', 'Description']).add).toEqual(['Media@0']);
  expect(said(header, ['Media', 'Title', 'Description']).remove).toEqual([true, false, false]);
});

test('one of several makes place for another, and many of them take any of them', () => {
  const item = element('Item', [oneOf(element('Link'), element('Page'))]);
  expect(said(item, ['Link'])).toEqual({ fits: true, add: [], remove: [false], swap: [['Page']] });
  const buttons = element('ButtonGroup', [
    many(oneOf(element('Button'), element('Input'), element('Separator'))),
  ]);
  const steps = said(buttons, ['Button', 'Separator']);
  expect(steps.add).toEqual(['Button@2', 'Input@2', 'Separator@2']);
  expect(steps.swap).toEqual([
    ['Input', 'Separator'],
    ['Button', 'Input'],
  ]);
});

test('a fragment is a group: a choice of several together, and a row that comes back', () => {
  // Two items or three, and nothing else.
  const exact = element('ToggleGroup', [
    oneOf(
      group(element('Item'), element('Item')),
      group(element('Item'), element('Item'), element('Item')),
    ),
  ]);
  expect(said(exact, ['Item', 'Item'])).toMatchObject({
    fits: true,
    add: ['Item@2'],
    remove: [false, false],
  });
  expect(said(exact, ['Item', 'Item', 'Item'])).toMatchObject({
    add: [],
    remove: [true, true, true],
  });
  const breadcrumb = element('List', [many(element('Item'), optional(element('Separator')))]);
  expect(said(breadcrumb, ['Item', 'Separator', 'Item']).fits).toBe(true);
  expect(said(breadcrumb, ['Separator', 'Item']).fits).toBe(false);
});

test('what the tree does not name is passed by, and counted where something is put', () => {
  const group_ = element('ToggleGroup', [many(element('Item'))]);
  expect(said(group_, ['Item', 'p'])).toEqual({
    fits: undefined,
    add: ['Item@2'],
    remove: [false, false],
    swap: [[], []],
  });
  expect(said(group_, ['p', 'Item', 'Item']).remove).toEqual([false, true, true]);
});

test('an element of the code is found in the tree by what it is in: a row of the head is not a row of the body', () => {
  const table = element('Table', [
    element('Header', [element('Row', [many(element('Head'))])]),
    element('Body', [many(element('Row', [many(element('Cell'))]))]),
  ]);
  const holds = (names: string[]) =>
    placeOf(table, names)?.parts.flatMap((part) =>
      part.parts.map((held) => 'name' in held && held.name),
    );
  expect(holds(['Table', 'Header', 'Row'])).toEqual(['Head']);
  expect(holds(['Table', 'Body', 'Row'])).toEqual(['Cell']);
  // The tree starts where the code first names its root.
  expect(holds(['div', 'Table', 'Body', 'Row'])).toEqual(['Cell']);
  expect(placeOf(table, ['Table', 'Row'])).toBeUndefined();
  expect(placeOf(table, ['div'])).toBeUndefined();
  // What stands around it and the tree does not name is passed by.
  expect(holds(['Table', 'div', 'Body', 'section', 'Row'])).toEqual(['Cell']);
  expect(placeOf(table, ['Table', 'Body', 'div'])).toBeUndefined();
});

test('a component in itself is found from the innermost one that leads somewhere', () => {
  const tabs = element('Tabs', [
    element('List', [many(element('Trigger'))]),
    many(element('Content')),
  ]);
  expect(placeOf(tabs, ['Tabs', 'Content', 'Tabs', 'List'])?.name).toBe('List');
  const menu = element('Menu', [element('Sub', [element('Menu', [element('Leaf')])])]);
  expect(placeOf(menu, ['Menu', 'Sub', 'Menu', 'Leaf'])?.name).toBe('Leaf');
});

test('what does not fit yet is offered what brings it closer, and what it cannot read it does not judge', () => {
  const tabs = element('Tabs', [element('List'), many(element('Content'))]);
  expect(said(tabs, [])).toEqual({
    fits: false,
    add: ['List@0', 'Content@0'],
    remove: [],
    swap: [],
  });
  expect(said(tabs, ['Content']).add).toEqual(['List@0', 'Content@1']);
  // Nothing that is wrong becomes right by one more.
  expect(said(tabs, ['Content', 'List']).add).toEqual([]);
  const radios = element('RadioGroup', [many(element('Item'))]);
  expect(stepsOf(radios, ['label', 'label']).fits).toBeUndefined();
});

test('a pattern that reads in many ways is read as fast as one that reads in one', () => {
  // Sections of a label that may be left out and items: every cut of a row of items is a way.
  const menu = element('Menu', [many(optional(element('Label')), many(element('Item')))]);
  const started = performance.now();
  const steps = stepsOf(
    menu,
    Array.from({ length: 40 }, () => 'Item'),
  );
  expect(steps.fits).toBe(true);
  expect(steps.add.map(({ name }) => name)).toEqual(['Label', 'Item']);
  expect(performance.now() - started).toBeLessThan(1000);
});

test('an element is written as the tree writes its tag, around the least it must hold', () => {
  const item = element('Item', [], { attributes: ' value="item"', text: 'Item' });
  expect(exampleOf(item)).toBe('<Item value="item">Item</Item>');
  expect(exampleOf(element('Separator'))).toBe('<Separator />');
  const sub = element('Sub', [
    element('Trigger', [], { text: 'More' }),
    optional(element('Label')),
    element('Content', [many(oneOf(item, element('Separator')))]),
  ]);
  expect(exampleOf(sub)).toBe(
    '<Sub>\n  <Trigger>More</Trigger>\n  <Content>\n    <Item value="item">Item</Item>\n  </Content>\n</Sub>',
  );
});
