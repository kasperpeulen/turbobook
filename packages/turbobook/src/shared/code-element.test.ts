import { expect, test } from 'vitest';

import { elementOf, firstElement, takesArgs, withProp } from './code-element.ts';

/** The element of `code` at the place where the code says `|`. */
const element = (code: string) => elementOf(code.replace('|', ''), code.indexOf('|'));
/** The code after the element at `|` was given `value` for `name`. */
const set = (code: string, name: string, value: unknown) =>
  withProp(code.replace('|', ''), code.indexOf('|'), name, value);

const group = `<ToggleGroup aria-label="Align" defaultValue={['center']} onValueChange={fn()}>
  <>
    <ToggleGroupItem value="left" disabled>
      le|ft
    </ToggleGroupItem>
    <Icon />
  </>
</ToggleGroup>`;

test('the element is the innermost one the caret is in, with what its tag writes as values', () => {
  expect(element(group)).toEqual({
    name: 'ToggleGroupItem',
    at: group.indexOf('<ToggleGroupItem'),
    props: { value: 'left', disabled: true, children: 'left' },
  });
});

test('a fragment has no name, so the caret in it is in the element around it', () => {
  expect(element(group.replace('|', '').replace('<>', '<>|'))).toEqual({
    name: 'ToggleGroup',
    at: 0,
    props: {
      'aria-label': 'Align',
      defaultValue: ['center'],
      onValueChange: { $instance: 'fn()' },
      children: expect.objectContaining({ $jsx: expect.any(String) }),
    },
  });
});

test('at the very start of the code the caret is in the first element', () => {
  expect(element('|<Button primary />')).toEqual({
    name: 'Button',
    at: 0,
    props: { primary: true },
  });
});

test('a value between braces is read when the code writes it out, and is the code when it does not', () => {
  const code = `<A| a={3} b={-1.5} c={false} d={null} e={{ k: 1, 'q': [true] }} f={() => 1} g={<B />} h={x} i={{ ...x }} />`;
  expect(element(code)?.props).toEqual({
    a: 3,
    b: -1.5,
    c: false,
    d: null,
    e: { k: 1, q: [true] },
    f: { $fn: '() => 1' },
    g: { $jsx: '<B />' },
    h: { $instance: 'x' },
    i: { $instance: '{ ...x }' },
  });
});

test('no element, no change', () => {
  expect(element('fn(|)')).toBeUndefined();
  expect(set('fn(|)', 'a', 1)).toBeUndefined();
});

test('a prop is written as it is most often written', () => {
  expect(set('<A| />', 'size', 'sm')).toBe('<A size="sm" />');
  expect(set('<A| />', 'disabled', true)).toBe('<A disabled />');
  expect(set('<A| />', 'disabled', false)).toBe('<A disabled={false} />');
  expect(set('<A| />', 'count', 3)).toBe('<A count={3} />');
  expect(set('<A| />', 'label', 'say "hi"')).toBe(`<A label={'say "hi"'} />`);
  expect(set('<A| />', 'value', ['a', { b: 1 }])).toBe(`<A value={['a', { b: 1 }]} />`);
  expect(set('<A|>x</A>', 'size', 'sm')).toBe('<A size="sm">x</A>');
});

test('a prop the tag has is written in its place, and taken out with the room before it', () => {
  expect(set('<A| size="sm" wide />', 'size', 'lg')).toBe('<A size="lg" wide />');
  expect(set('<A| size="sm" wide />', 'size', undefined)).toBe('<A wide />');
  expect(set('<A| size="sm" wide />', 'wide', undefined)).toBe('<A size="sm" />');
  expect(set('<A| />', 'size', undefined)).toBeUndefined();
});

test('a new prop of a tag with one prop a line gets a line of its own', () => {
  expect(set('<A|\n  size="sm"\n  wide\n/>', 'count', 3)).toBe(
    '<A\n  size="sm"\n  wide\n  count={3}\n/>',
  );
});

test('text between the tags is the children, and keeps the room around it', () => {
  expect(set(group, 'children', 'start')).toContain(
    'disabled>\n      start\n    </ToggleGroupItem>',
  );
  expect(set('<A|>x</A>', 'children', '')).toBe('<A></A>');
  expect(set('<A|></A>', 'children', 'x')).toBe('<A>x</A>');
  expect(set('<A|>x</A>', 'children', 'a < b')).toBe(`<A>{'a < b'}</A>`);
});

test('a tag that closes itself gets a closing tag for its text', () => {
  expect(set('<A| size="sm" />', 'children', 'x')).toBe('<A size="sm">x</A>');
  expect(set('<A| />', 'children', '')).toBeUndefined();
});

test('children that are more than text are not written over', () => {
  expect(set('<A|><B /></A>', 'children', 'x')).toBeUndefined();
});

test('a place between two elements is in the inner one, on either side of it', () => {
  expect(element('<A>|<B /></A>')?.name).toBe('B');
  expect(element('<A><B />|</A>')?.name).toBe('B');
  expect(element('<A><B /> | </A>')?.name).toBe('A');
});

test("a story's controls start with the first element that is its component, and else with the first", () => {
  const code = '<div><Label>Name</Label><Input size="sm" /><Input /></div>';
  expect(firstElement(code, 'Input')).toEqual({
    name: 'Input',
    at: code.indexOf('<Input'),
    props: { size: 'sm' },
  });
  expect(firstElement(code, 'Button')?.name).toBe('div');
  expect(firstElement(code)?.name).toBe('div');
  expect(firstElement('args.label')).toBeUndefined();
});

test('a function takes args when it has a parameter, and JSX never does', () => {
  expect(takesArgs('<Button primary />')).toBe(false);
  expect(takesArgs('() => <Button primary />')).toBe(false);
  expect(takesArgs('<Button onClick={(event) => go(event)} />')).toBe(false);
  expect(takesArgs('args => <Button {...args} />')).toBe(true);
  expect(
    takesArgs(
      '() => {\n  const [on, setOn] = useState(false);\n  return <Toggle pressed={on} onPressedChange={(next) => setOn(next)} />;\n}',
    ),
  ).toBe(false);
  expect(takesArgs('(args) => <Button {...args} />')).toBe(true);
  expect(takesArgs('({ label }) => <Button label={label} />')).toBe(true);
  expect(takesArgs('function (args) {\n  return <Button {...args} />;\n}')).toBe(true);
});

test('the elements of a function are read and written as those of JSX', () => {
  const code =
    '() => {\n  const [value, setValue] = useState([1]);\n  return <Slider| aria-label="Opacity" value={value} onValueChange={setValue} />;\n}';
  expect(element(code)?.props).toEqual({
    'aria-label': 'Opacity',
    value: { $instance: 'value' },
    onValueChange: { $instance: 'setValue' },
  });
  expect(set(code, 'disabled', true)).toContain('onValueChange={setValue} disabled />');
});
