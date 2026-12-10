import {
  CheckIcon,
  ChevronSmallDownIcon,
  CopyIcon,
  EyeCloseIcon,
  EyeIcon,
  LocationIcon,
  ShareAltIcon,
} from '@storybook/icons';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { reports } from 'turbobook/contracts';
import {
  api,
  cn,
  read,
  rerun,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tool,
  useLinkParameter,
  usePageState,
  useParams,
  useReport,
  useStoryGlobal,
  useSuspenseQuery,
  type LoaderArgs,
} from 'turbobook/manager';

import type server from './api.ts';
import {
  a11yResult,
  HIGHLIGHT,
  type A11yHighlight,
  type A11yList,
  type A11yNode,
  type A11yParameters,
  type A11yResult,
  type A11yRule,
} from './report.ts';

/** What the check found in a story in the server's last run. The loader and the panel ask for it with these words. */
const a11y = (storyId: string) =>
  read(api<typeof server>().a11y[':storyId'], { param: { storyId } });
/** The story itself: the core's answer, which the story's page has asked for already. */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) =>
  Promise.all([
    context.queryClient.query(a11y(params.storyId)),
    context.queryClient.query(story(params.storyId)),
  ]);

/**
 * A finding as a link says it, `?a11y=violations.color-contrast.1`: a list, a rule, and an element
 * of it counted from 1, as in Storybook's links.
 */
const linkOf = (list: A11yList, rule: string, element: number) => `${list}.${rule}.${element + 1}`;
function readLink(link: string | undefined): Required<A11yHighlight> | undefined {
  const [, list, rule, element] =
    /^(violations|passes|incomplete)\.([\w-]+)\.(\d+)$/.exec(link ?? '') ?? [];
  return list ? { list: list as A11yList, rule, element: Number(element) - 1 } : undefined;
}

const LISTS: [list: A11yList, title: string, none: string][] = [
  ['violations', 'Violations', 'No rule failed.'],
  ['passes', 'Passes', 'No rule passed.'],
  ['incomplete', 'Inconclusive', 'Every rule could be decided.'],
];

/**
 * The Accessibility panel. It shows the story that is on this page: what the story page of this tab
 * found when it checked it. The server's last run is of the story as it is written, so that counts
 * for a page that shows the story so, until the tab's own check is in: such a page arrives with the
 * findings. With other args or globals the panel says which story its findings are of, since the
 * sidebar keeps saying how the story went as it is written.
 *
 * Which finding is highlighted in the story is the story's own global `a11yHighlight`.
 */
export default function A11yPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(a11y(storyId));
  const { data: entry } = useSuspenseQuery(story(storyId));
  // A link to a finding opens its list and its rule, on the server too, and chooses its element.
  const link = useLinkParameter('a11y');
  const linked = readLink(link);
  const [list, setList] = useState<A11yList>(linked?.list ?? 'violations');
  const [open, setOpen] = useState<Record<string, boolean>>(
    linked ? { [`${linked.list}/${linked.rule}`]: true } : {},
  );
  const [highlight, setHighlight] = useStoryGlobal<A11yHighlight>(storyId, HIGHLIGHT);
  // A static page hears of a link only once it has come to life: its list and rule open then.
  const [followed, follow] = useState(link);
  if (link !== followed) {
    follow(link);
    if (linked) {
      setList(linked.list);
      setOpen((open) => ({ ...open, [`${linked.list}/${linked.rule}`]: true }));
    }
  }
  // The element is chosen in the story once the page has come to life (the story's own globals are
  // the tab's), and its rule is scrolled into view, as in Storybook. Then the link leaves the URL.
  const rules = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = readLink(link);
    if (!element) return;
    setHighlight(element);
    rules.current
      ?.querySelector(`[data-rule="${CSS.escape(element.rule)}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, [link, setHighlight]);
  // Until then the element of the link is the chosen one: the first paint shows it so.
  const chosen = highlight ?? linked;

  // A run that starts takes the facts of the one before away, so the panel keeps what the tab's last
  // check found while the next run is under way. A run that is over without a check has none: it
  // failed before it got that far, or the story is not checked any more.
  const live = useReport(a11yResult, storyId);
  const phase = useReport(reports.render, storyId)?.phase;
  const over = phase === 'played' || phase === 'failed';
  const [kept, keep] = useState<{ storyId: string; result: A11yResult }>();
  if (live && kept?.result !== live) keep({ storyId, result: live });
  const own = live ?? (!over && kept?.storyId === storyId ? kept.result : undefined);
  const { args, globals } = usePageState(storyId);
  const written = Object.keys(args).length + Object.keys(globals).length === 0;
  const result: A11yResult | undefined = own ?? (written ? data.result : null) ?? undefined;
  // Other args or globals are shown and not checked again. The story page says so, and draws no
  // highlight from findings of before: a line of then could be around anything now.
  const changed = result?.changed === true;
  // The story page draws a highlight from the check of the run it is in. While a run is under way
  // there is none yet, and what the panel keeps is of the run before: nothing would be drawn.
  const drawn = !changed && (live !== undefined || own === undefined);

  const parameters = (useReport(reports.prepared, storyId) ?? entry.prepared)?.parameters.a11y as
    | A11yParameters
    | undefined;
  const lit = (rule?: string) =>
    drawn && highlight?.list === list && highlight.rule === rule && highlight.element === undefined;
  const light = (rule?: string) =>
    setHighlight(lit(rule) ? undefined : { list, ...(rule !== undefined && { rule }) });
  const choose = (next: A11yList) => {
    setList(next);
    // Every finding of the list was highlighted: now every finding of this one is. One rule was: its line goes with its list.
    if (highlight) setHighlight(highlight.rule === undefined ? { list: next } : undefined);
  };
  // A run that went to its end and reported no check: the story's preview file does not list this
  // addon. The server's last run says so on first paint, and goes on saying it while this tab's run
  // is under way, so nothing blinks; this tab's run says it once it is over. A run that failed
  // before the check says nothing of it.
  const serverUnchecked =
    written &&
    !data.result &&
    entry.prepared !== undefined &&
    entry.facts[reports.render.kind]?.status !== 'error';
  const ranUnchecked = phase === 'played' ? !live : phase === 'failed' ? false : serverUnchecked;
  // What a list shows in place of its rules: the check that failed, or that the story is not checked.
  const instead = result?.error ? (
    <div className="px-[15px] py-3" data-testid="a11y-error">
      <p className="text-destructive mb-1 text-[13px] font-bold">The check itself failed</p>
      <pre className="font-mono text-[12px] leading-5 whitespace-pre-wrap">
        {result.error.message}
      </pre>
    </div>
  ) : parameters?.test === 'off' && !result ? (
    <Note title="This story is not checked">
      Its <Code>parameters.a11y.test</Code> is <Code>'off'</Code>.
    </Note>
  ) : !result && ranUnchecked ? (
    <Note title="This story was not checked">
      Its run ended without the check. The check is this addon's preview entry: the story's preview
      file imports <Code>@turbobook/addon-a11y/preview</Code> and lists <Code>a11y()</Code> in its{' '}
      <Code>addons</Code>.
    </Note>
  ) : undefined;

  return (
    <Tabs
      ref={rules}
      value={list}
      onValueChange={choose}
      className="gap-0"
      data-testid="a11y"
      data-status={result?.status}
    >
      <div className="border-border bg-muted sticky top-0 z-10 flex h-10 items-center border-b pr-2.5">
        <TabsList
          variant="line"
          aria-label="Findings"
          className="gap-0 p-0 group-data-horizontal/tabs:h-full"
        >
          {LISTS.map(([each, title]) => (
            <TabsTrigger key={each} value={each} className={TAB}>
              {title}
              {/* Its place is there while nothing is known, so a result that arrives moves no tab. */}
              <span
                className="bg-secondary inline-flex h-4 min-w-[26px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none empty:invisible"
                data-testid={`a11y-count-${each}`}
              >
                {result?.[each].length}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
        <span className="flex-1" />
        <Tool
          label={`Highlight ${LISTS.find(([each]) => each === list)![1].toLowerCase()} in the story`}
          active={lit()}
        >
          {/* What is on can be switched off, also in a list that has nothing to highlight. */}
          <button
            type="button"
            disabled={!drawn || (!lit() && !result?.[list].length)}
            onClick={() => light()}
          >
            {lit() ? <EyeCloseIcon /> : <EyeIcon />}
          </button>
        </Tool>
      </div>
      {changed ? (
        <p
          className="border-border bg-warning/10 flex items-center gap-3 border-b px-[15px] py-2 text-[13px]"
          data-testid="a11y-changed"
          role="status"
        >
          <span className="min-w-0 flex-1">
            The story changed after it was checked. These are the findings of before.
          </span>
          <button
            type="button"
            className="text-primary shrink-0 cursor-pointer font-bold hover:underline"
            onClick={rerun}
          >
            Run it again
          </button>
        </p>
      ) : (
        result &&
        !written && (
          <p
            className="border-border text-muted-foreground border-b px-[15px] py-2 text-[13px]"
            data-testid="a11y-of-this-page"
          >
            These are the findings of the story as this page shows it, with other args or globals.
            The sidebar says how the story went as it is written.
          </p>
        )
      )}
      {LISTS.map(([each, title, none]) => (
        <TabsContent key={each} value={each} className="text-[13px]">
          {instead ?? (
            <>
              <ul aria-label={title}>
                {result?.[each].map((rule) => (
                  <Rule
                    key={rule.id}
                    rule={rule}
                    open={open[`${each}/${rule.id}`] === true}
                    onToggle={() =>
                      setOpen((open) => ({
                        ...open,
                        [`${each}/${rule.id}`]: !open[`${each}/${rule.id}`],
                      }))
                    }
                    lit={lit(rule.id)}
                    onLight={drawn ? () => light(rule.id) : undefined}
                    chosen={
                      chosen?.list === each && chosen.rule === rule.id ? chosen.element : undefined
                    }
                    onChoose={(element) =>
                      setHighlight(
                        highlight?.list === each &&
                          highlight.rule === rule.id &&
                          highlight.element === element
                          ? undefined
                          : { list: each, rule: rule.id, element },
                      )
                    }
                    linkTo={(element) => linkOf(each, rule.id, element)}
                  />
                ))}
              </ul>
              {/* Nothing is said about a story before its check has been heard from. */}
              {result?.[each].length === 0 && (
                <p className="text-muted-foreground px-[15px] py-4">{none}</p>
              )}
            </>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}

/** The tabs of the three lists as Storybook has them: a line under the one that is open. The rest is the core's `Tabs`. */
const TAB =
  'text-muted-foreground hover:text-foreground data-active:text-primary dark:data-active:text-primary h-full flex-none cursor-pointer rounded-none border-0 px-[15px] py-0 text-[13px] font-bold after:bg-primary group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:h-[3px]';

const Code = ({ children }: { children: string }) => (
  <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">
    {children}
  </code>
);

function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="text-muted-foreground px-5 py-8 text-center text-[13px]">
      <p className="text-foreground font-bold">{title}</p>
      <p className="mt-1">{children}</p>
    </div>
  );
}

const IMPACT = {
  minor: 'bg-secondary text-muted-foreground',
  moderate: 'bg-warning/20 text-warning-foreground',
  serious: 'bg-destructive/15 text-destructive',
  critical: 'bg-destructive/15 text-destructive',
};

/**
 * A rule and the elements it has in this list. Closed it is a line: what the rule asks for, how
 * bad it is when it fails, and how many elements. Open it says what to do about it, and lists the
 * elements.
 */
function Rule({
  rule,
  open,
  onToggle,
  lit,
  onLight,
  chosen,
  onChoose,
  linkTo,
}: {
  rule: A11yRule;
  open: boolean;
  onToggle: () => void;
  lit: boolean;
  onLight?: () => void;
  /** The element that is chosen in the story, by its place. */
  chosen?: number;
  onChoose: (element: number) => void;
  /** An element as a link says it (`?a11y=`). */
  linkTo: (element: number) => string;
}) {
  return (
    <li className="border-border border-b" data-testid="a11y-rule" data-rule={rule.id}>
      <div className="flex items-center pr-2.5">
        <button
          type="button"
          aria-expanded={open}
          className="hover:bg-hover/50 flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2 pr-2.5 pl-[15px] text-left text-[13px] outline-none focus-visible:shadow-[inset_3px_0_0_0_var(--ring)]"
          onClick={onToggle}
        >
          <ChevronSmallDownIcon
            className={cn(
              'text-muted-foreground shrink-0 transition-transform',
              !open && '-rotate-90',
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="font-bold">{rule.help}</span>{' '}
            <code className="text-muted-foreground font-mono text-[12px]">{rule.id}</code>
          </span>
          {rule.impact && (
            <span
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-none font-bold capitalize',
                IMPACT[rule.impact],
              )}
            >
              {rule.impact}
            </span>
          )}
          <span
            className="text-muted-foreground w-6 shrink-0 text-right tabular-nums"
            data-testid="a11y-total"
          >
            {rule.total}
            <span className="sr-only"> {rule.total === 1 ? 'element' : 'elements'}</span>
          </span>
        </button>
        <Tool label={`Highlight ${rule.id} in the story`} active={lit}>
          <button type="button" disabled={!onLight} onClick={onLight}>
            {lit ? <EyeCloseIcon /> : <EyeIcon />}
          </button>
        </Tool>
      </div>
      {open && (
        <div className="pr-[15px] pb-3 pl-[39px] text-[13px]">
          <p>
            {rule.description}.{' '}
            <a
              href={rule.helpUrl}
              target="_blank"
              rel="noreferrer"
              className="text-primary inline-flex items-center gap-1 no-underline hover:underline"
            >
              How to fix it
              <ShareAltIcon className="size-2.5" />
            </a>
          </p>
          <ol className="mt-2 flex flex-col gap-2">
            {rule.nodes.map((node, index) => (
              <Element
                key={index}
                node={node}
                chosen={chosen === index}
                // An element that is in a shadow tree or a frame gets no line, and is not scrolled to.
                onChoose={node.target.length === 1 ? onLight && (() => onChoose(index)) : undefined}
                // Inside a shadow tree or a frame: no line, so nothing to jump to.
                jumps={node.target.length === 1}
                link={linkTo(index)}
              />
            ))}
          </ol>
          {rule.total > rule.nodes.length && (
            <p className="text-muted-foreground mt-2">And {rule.total - rule.nodes.length} more.</p>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * An element: where it is, and for a finding the element as it is written and what is wrong with
 * it, in axe's words. "Jump to element" chooses it in the story: a line around it alone, scrolled
 * into view. "Copy link" copies a link to this page with this element chosen.
 */
function Element({
  node,
  chosen,
  onChoose,
  jumps,
  link,
}: {
  node: A11yNode;
  chosen: boolean;
  /** Absent while there is nothing to draw from (a run is under way). */
  onChoose?: () => void;
  jumps: boolean;
  link: string;
}) {
  const where = useId();
  const [copied, setCopied] = useState<'Copied' | 'Copy failed'>();
  const copy = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('a11y', link);
    // There is no clipboard where the page is not a secure context: a dev server on another machine's address.
    const said = await navigator.clipboard
      ?.writeText(url.href)
      .then(() => 'Copied' as const)
      .catch(() => undefined);
    setCopied(said ?? 'Copy failed');
    setTimeout(() => setCopied(undefined), 2000);
  };
  return (
    <li
      className={cn(
        'border-border bg-muted/50 rounded-md border px-2.5 py-2',
        chosen && 'border-primary bg-primary/5',
      )}
      data-testid="a11y-element"
      data-chosen={chosen || undefined}
    >
      <div className="flex items-start gap-2">
        <code id={where} className="min-w-0 flex-1 font-mono text-[12px] break-words">
          {node.target.join(' » ')}
        </code>
        {/* Each button says which element it is about: there is one pair per element. */}
        {jumps && (
          <button
            type="button"
            className={ACTION}
            aria-pressed={chosen}
            aria-describedby={where}
            disabled={!onChoose}
            onClick={onChoose}
          >
            <LocationIcon /> Jump to element
          </button>
        )}
        <button
          type="button"
          className={ACTION}
          aria-describedby={where}
          onClick={() => void copy()}
        >
          {copied === 'Copied' ? <CheckIcon /> : <CopyIcon />}
          <span aria-live="polite">{copied ?? 'Copy link'}</span>
        </button>
      </div>
      {node.html && (
        <pre className="text-muted-foreground mt-1 font-mono text-[12px] leading-5 break-words whitespace-pre-wrap">
          {node.html}
        </pre>
      )}
      {node.summary && <p className="mt-1 leading-5 whitespace-pre-wrap">{node.summary}</p>}
    </li>
  );
}

/** A small button with an icon and a word, as Storybook's under an element. */
const ACTION =
  'border-border bg-background hover:bg-hover/50 aria-pressed:border-primary aria-pressed:text-primary inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-[12px] font-bold disabled:cursor-default disabled:opacity-50 [&_svg]:size-3';
