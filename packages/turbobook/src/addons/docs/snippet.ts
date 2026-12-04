// A story that is its component and its args is shown as the JSX it renders: `<Button primary
// label="Go" />`. The page writes it itself, from the args as they are now, so the code under a
// story follows its controls. The rest of a page's code is coloured by Shiki on the server; this is
// the one piece of code the manager writes, so it colours it the same way, token by token, with the
// colours Shiki gives those tokens (GitHub's light theme, and its dark one as a variable).
import { isOpaque } from 'turbobook/contracts';

type Kind = 'plain' | 'tag' | 'attr' | 'operator' | 'string' | 'constant';
export type Token = [kind: Kind, text: string];

/** Shiki's colours for each kind of token, light and dark: what `github-light` and `github-dark` give JSX. */
export const COLOURS: Record<Kind, [light: string, dark: string]> = {
  plain: ['#24292E', '#E1E4E8'],
  tag: ['#005CC5', '#79B8FF'],
  attr: ['#6F42C1', '#B392F0'],
  operator: ['#D73A49', '#F97583'],
  string: ['#032F62', '#9ECBFF'],
  constant: ['#005CC5', '#79B8FF'],
};

/** A value as it is written in a prop: the tokens between `=` and the next prop. `undefined` when the prop is not written at all. */
function valueOf(value: unknown): Token[] | undefined {
  if (value === undefined || (typeof value === 'object' && value !== null && '$undefined' in value))
    return;
  if (typeof value === 'string')
    return /["\n]/.test(value)
      ? [
          ['plain', '{'],
          ['string', JSON.stringify(value)],
          ['plain', '}'],
        ]
      : [['string', `"${value}"`]];
  if (typeof value === 'number' || typeof value === 'boolean' || value === null)
    return [
      ['plain', '{'],
      ['constant', String(value)],
      ['plain', '}'],
    ];
  if (typeof value === 'function' || (typeof value === 'object' && '$fn' in value))
    return [
      ['plain', '{() '],
      ['operator', '=>'],
      ['plain', ' {}}'],
    ];
  if (isOpaque(value)) return [['plain', `{${Object.values(value as object)[0]}}`]];
  return [['plain', `{${literal(value)}}`]];
}

/** An array or an object as it is written in code: `{ name: 'Jane Doe' }`. */
function literal(value: unknown): string {
  if (typeof value === 'string') return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (typeof value === 'function' || isOpaque(value))
    return isOpaque(value) && !('$fn' in value) ? String(Object.values(value)[0]) : '() => {}';
  if (Array.isArray(value)) return `[${value.map(literal).join(', ')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value).filter(
      ([, item]) =>
        item !== undefined && !(typeof item === 'object' && item !== null && '$undefined' in item),
    );
    return entries.length === 0
      ? '{}'
      : `{ ${entries.map(([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : `'${key}'`}: ${literal(item)}`).join(', ')} }`;
  }
  return String(value);
}

/**
 * The JSX of a component with these props, as Storybook writes it: the props in the order of their
 * names, each on a line of its own when there is more than one, and `children` between the tags
 * when it is text.
 */
export function printJsx(component: string, args: Record<string, unknown>): Token[] {
  const { children, ...props } = args;
  const attributes = Object.keys(props)
    .sort()
    .flatMap((name): Token[][] => {
      const value = valueOf(props[name]);
      if (!value) return [];
      // `true` is written as the name alone.
      return [
        value.length === 3 && value[1][1] === 'true'
          ? [['attr', name]]
          : [['attr', name], ['operator', '='], ...value],
      ];
    });
  const text =
    typeof children === 'string' || typeof children === 'number' ? String(children) : undefined;
  const many = attributes.length > 1;
  const tokens: Token[] = [
    ['plain', '<'],
    ['tag', component],
  ];
  for (const attribute of attributes) tokens.push(['plain', many ? '\n  ' : ' '], ...attribute);
  if (text === undefined) tokens.push(['plain', many ? '\n/>' : ' />']);
  else
    tokens.push(
      ['plain', many ? '\n>\n  ' : '>'],
      ['plain', text],
      ['plain', many ? '\n</' : '</'],
      ['tag', component],
      ['plain', '>'],
    );
  return tokens;
}

/** The text of the tokens: what "Copy code" copies. */
export const textOf = (tokens: Token[]) => tokens.map(([, text]) => text).join('');
