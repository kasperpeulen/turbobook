// What the accessibility check says about a story, and the state that highlights one finding in it.
// Both halves of the addon read this file: the story page writes the report, a panel reads it.
import type { ContextSpec, RunOptions, Spec } from 'axe-core';
import { defineReport, type ErrorInfo, type FactFields } from 'sb/contracts';

/** An element a rule looked at. */
export type A11yNode = {
  /** A CSS selector that finds the element in the story page. */
  target: string;
  /** The element as it is written, cut short. */
  html: string;
  /** Of a rule that failed or could not be decided: what is wrong with this element, in axe's words. */
  summary?: string;
};

export type A11yRule = {
  /** axe's name of the rule: `color-contrast`. */
  id: string;
  /** What the rule asks for, in a line: "Elements must meet minimum color contrast ratio thresholds". */
  help: string;
  description: string;
  /** Where the rule is explained. */
  helpUrl: string;
  /** How bad it is for a person when the rule fails. */
  impact?: 'minor' | 'moderate' | 'serious' | 'critical';
  /** What the rule belongs to: `wcag2aa`, `best-practice`. */
  tags: string[];
  nodes: A11yNode[];
};

/** A rule is in a list with the elements it has there: one with a button that fails and one that passes is in two. */
export type A11yList = 'violations' | 'incomplete' | 'passes';

/**
 * The fact `a11y/result`: the rules that failed, those axe could not decide, and those that passed.
 * `count` is the number of rules that failed. `status` is `success` without one, and with one
 * `warning` or `error`, as the story's `parameters.a11y.test` says. `error`: the check itself failed.
 */
export type A11yResult = FactFields & Record<A11yList, A11yRule[]> & { error?: ErrorInfo };
export const a11yResult = defineReport<A11yResult>('a11y/result');

/** `parameters.a11y`, of a story, its meta or the project. The innermost says it. */
export type A11yParameters = {
  /**
   * `todo`, the default: a rule that fails is a warning.
   * `error`: it is an error.
   * `off`: the story is not checked.
   */
  test?: 'off' | 'todo' | 'error';
  /** What is checked: a selector, or `{ include, exclude }`. Left out, the whole page. */
  context?: ContextSpec;
  /** What axe is configured with (`axe.configure`): `{ rules: [{ id: 'color-contrast', enabled: false }] }`. */
  config?: Spec;
  /** The options of the run (`axe.run`): `{ runOnly: ['wcag2a', 'wcag2aa'] }`. */
  options?: RunOptions;
};

/**
 * Highlighting is state, not a message: this global, set for one story. The page draws a line
 * around the elements that the rule has in that list, in what its own last check found.
 * Without it nothing is highlighted.
 */
export const HIGHLIGHT = 'a11yHighlight';
export type A11yHighlight = { list: A11yList; rule: string };
