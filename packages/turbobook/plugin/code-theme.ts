// The palette of `shared/code-colours.ts` as two themes of Shiki, light and dark. A theme of Shiki
// gives a colour to a scope of a TextMate grammar; where two rules match, the one that names the
// deeper scope wins, and a scope no rule names is plain.
import type { ThemeRegistration } from 'shiki';

import { CODE_BACKGROUND, CODE_COLOURS, type CodeKind } from '../src/shared/code-colours.ts';

const SCOPES: Record<CodeKind, string[]> = {
  comment: ['comment', 'punctuation.definition.comment', 'markup.quote'],
  keyword: [
    'keyword',
    'storage',
    // Words among the operators: `new`, `typeof`, `in`, `instanceof`.
    'keyword.operator.new',
    'keyword.operator.expression',
  ],
  // A grammar calls `=`, `=>` and `...` keywords too. A reader does not.
  plain: [
    'keyword.operator',
    'storage.type.function.arrow',
    'punctuation',
    'meta.brace',
    // What is computed inside a template string is code again, not text.
    'meta.template.expression',
    'meta.embedded',
  ],
  tag: ['entity.name.tag'],
  definition: [
    'entity.name.function',
    'support.function',
    'support.class.component',
    'entity.name.command',
    'markup.heading',
    'entity.name.section',
  ],
  property: [
    'entity.other.attribute-name',
    'meta.object-literal.key',
    // A key whose value is a function is still a key: `render: (args) => …`.
    'meta.object-literal.key entity.name.function',
    'variable.other.property',
    'variable.other.object.property',
    'variable.object.property',
    'support.variable.property',
    'support.type.property-name',
    'punctuation.support.type.property-name',
    // The keys of YAML, which its grammar calls tags.
    'entity.name.tag.yaml',
    'markup.underline.link',
  ],
  static: ['constant.numeric', 'constant.language', 'constant.other.color', 'keyword.other.unit'],
  string: ['string', 'punctuation.definition.string', 'markup.inline.raw'],
};

const theme = (type: 'light' | 'dark'): ThemeRegistration & { name: string } => {
  const pick = type === 'light' ? 0 : 1;
  return {
    name: `turbobook-${type}`,
    type,
    colors: {
      'editor.foreground': CODE_COLOURS.plain[pick],
      'editor.background': CODE_BACKGROUND[pick],
    },
    tokenColors: [
      ...(Object.keys(SCOPES) as CodeKind[]).map((kind) => ({
        scope: SCOPES[kind],
        settings: { foreground: CODE_COLOURS[kind][pick] },
      })),
      { scope: ['markup.bold', 'markup.heading'], settings: { fontStyle: 'bold' } },
      { scope: 'markup.italic', settings: { fontStyle: 'italic' } },
    ],
  };
};

export const LIGHT = theme('light');
export const DARK = theme('dark');
