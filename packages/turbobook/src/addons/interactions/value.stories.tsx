import preview from '../../../.turbobook/preview.tsx';
import { Call } from './value.tsx';

const meta = preview.meta({
  title: 'Panels/Interactions/Call',
  component: Call,
  decorators: [(Story) => <div className="font-mono text-[12px] leading-5">{Story()}</div>],
});

/** A call reads as it was written: the object, the method, and what it was called with. */
export const AUserEvent = meta.story({
  args: {
    step: { name: 'userEvent.type', args: [{ $element: 'input#email.field' }, 'ada@example.com'] },
  },
});

/** An assertion is written around what it is about. */
export const AnAssertion = meta.story({
  args: {
    step: {
      name: 'expect.not.toHaveTextContent',
      args: ['Thanks!'],
      subject: { $element: 'p.thanks' },
    },
  },
});

/** A group is the name its author gave it. */
export const AGroup = meta.story({ args: { step: { name: 'step', args: ['Fill in the form'] } } });

/** Every kind of value a call can be given: what JSON says, and the markers for what cannot leave the story page. */
export const EveryValue = meta.story({
  args: {
    step: {
      name: 'expect.toEqual',
      subject: { $fn: 'onSubscribe' },
      args: [
        'text',
        42,
        true,
        null,
        { $undefined: true },
        { $date: '2026-01-15T09:30:00.000Z' },
        { $fn: 'anonymous' },
        { $jsx: 'Button' },
        { $instance: '/subscribe/i' },
        { name: 'Ada', tags: ['math'] },
        {},
      ],
    },
  },
});

/** A list and a text that are long are cut short. */
export const LongValues = meta.story({
  args: {
    step: {
      name: 'expect.toEqual',
      subject: Array.from({ length: 12 }, (_, index) => index),
      args: [
        'A story captures the rendered state of a UI component. Developers write several stories per component, one for each state it can be in, with the args it needs.',
      ],
    },
  },
  decorators: [(Story) => <div className="w-[600px]">{Story()}</div>],
});
