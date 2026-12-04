import { ChevronSmallDownIcon, EyeCloseIcon, EyeIcon, ShareAltIcon } from '@storybook/icons';
import { useEffect, useState } from 'react';
import { reports } from 'sb/contracts';
import { api, cn, read, rerun, Tool, usePageState, useParams, useReport, useStoryGlobal, useSuspenseQuery, type LoaderArgs } from 'sb/manager';

import type server from './api.ts';
import { a11yResult, HIGHLIGHT, type A11yHighlight, type A11yList, type A11yNode, type A11yParameters, type A11yResult, type A11yRule } from './report.ts';

/** What the check found in a story in the server's last run. The loader and the panel ask for it with these words. */
const a11y = (storyId: string) => read(api<typeof server>().a11y[':storyId'], { param: { storyId } });
/** The story itself: the core's answer, which the story's page has asked for already. */
const story = (storyId: string) => read(api().story[':storyId'], { param: { storyId } });

export const loader = ({ params, context }: LoaderArgs) => Promise.all([context.queryClient.fetchQuery(a11y(params.storyId)), context.queryClient.fetchQuery(story(params.storyId))]);

const LISTS: [list: A11yList, title: string, none: string][] = [
  ['violations', 'Violations', 'No rule failed.'],
  ['passes', 'Passes', 'No rule passed.'],
  ['incomplete', 'Inconclusive', 'Every rule could be decided.'],
];

/**
 * The Accessibility panel. Three things say what it shows:
 *   the server      what the check found in the last run it kept, so a page arrives with the findings
 *   the story page  of this tab: what its own check found, once its run has come that far
 *   the session     which finding is highlighted in the story (the story's global `a11yHighlight`)
 */
export default function A11yPanel() {
  const { storyId } = useParams();
  const { data } = useSuspenseQuery(a11y(storyId));
  const { data: entry } = useSuspenseQuery(story(storyId));
  const [list, setList] = useState<A11yList>('violations');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [highlight, setHighlight] = useStoryGlobal<A11yHighlight>(storyId, HIGHLIGHT);

  // What the tab's own check found is newer than the server's. A run that starts takes the facts
  // of the one before away, so the panel keeps what the last check found until the next has ended.
  const live = useReport(a11yResult, storyId);
  const state = JSON.stringify(usePageState(storyId));
  const [kept, keep] = useState<{ storyId: string; result: A11yResult; state: string }>();
  if (live && kept?.result !== live) keep({ storyId, result: live, state });
  const own = kept?.storyId === storyId ? kept : undefined;
  const result: A11yResult | undefined = live ?? own?.result ?? data.result ?? undefined;

  // Other args or globals are shown and not checked again: the findings are then those of what
  // the story was before. A line around an element of then could be around anything now.
  const changed = own !== undefined && own.state !== state;
  useEffect(() => {
    if (changed) setHighlight(undefined);
  }, [changed]);

  const parameters = (useReport(reports.prepared, storyId) ?? entry.prepared)?.parameters.a11y as A11yParameters | undefined;
  const rules = result?.[list] ?? [];
  const lit = (rule?: string) => highlight?.list === list && highlight.rule === rule;
  const light = (rule?: string) => setHighlight(lit(rule) ? undefined : { list, ...(rule !== undefined && { rule }) });
  const [, title, none] = LISTS.find(([each]) => each === list)!;

  return (
    <div data-testid="a11y" data-status={result?.status}>
      <div className="border-border bg-muted sticky top-0 z-10 flex h-10 items-center border-b pr-2.5">
        <div className="flex h-full" role="tablist" aria-label="Findings">
          {LISTS.map(([each, title]) => (
            <button
              key={each}
              type="button"
              role="tab"
              aria-selected={each === list}
              className="text-muted-foreground hover:text-foreground aria-selected:border-primary aria-selected:text-primary focus-visible:ring-ring flex h-full cursor-pointer items-center gap-1.5 border-b-[3px] border-transparent px-[15px] text-[13px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-inset"
              onClick={() => {
                setList(each);
                // Every finding of the list was highlighted: now every finding of this one is.
                if (highlight && highlight.rule === undefined) setHighlight({ list: each });
              }}
            >
              {title}
              {/* Its place is there while nothing is known, so a result that arrives moves no tab. */}
              <span className="bg-secondary inline-flex h-4 min-w-[26px] items-center justify-center rounded-full px-1.5 text-[11px] leading-none empty:invisible" data-testid={`a11y-count-${each}`}>
                {result?.[each].length}
              </span>
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Tool label={lit() ? 'Hide highlights' : `Highlight ${title.toLowerCase()} in the story`} active={lit()}>
          <button type="button" disabled={rules.length === 0} onClick={() => light()}>
            {lit() ? <EyeCloseIcon /> : <EyeIcon />}
          </button>
        </Tool>
      </div>
      {changed && (
        <p className="border-border bg-warning/10 flex items-center gap-3 border-b px-[15px] py-2 text-[13px]" data-testid="a11y-changed" role="status">
          <span className="min-w-0 flex-1">The story changed after it was checked. These are the findings of before.</span>
          <button type="button" className="text-primary shrink-0 cursor-pointer font-bold hover:underline" onClick={rerun}>
            Run it again
          </button>
        </p>
      )}
      {result?.error ? (
        <div className="px-[15px] py-3" data-testid="a11y-error">
          <p className="text-destructive mb-1 text-[13px] font-bold">The check itself failed</p>
          <pre className="font-mono text-[12px] leading-5 whitespace-pre-wrap">{result.error.message}</pre>
        </div>
      ) : parameters?.test === 'off' && !result ? (
        <Note title="This story is not checked">
          Its <Code>parameters.a11y.test</Code> is <Code>'off'</Code>.
        </Note>
      ) : (
        <>
          <ul aria-label={title}>
            {rules.map((rule) => (
              <Rule key={rule.id} rule={rule} open={open[`${list}/${rule.id}`] === true} onToggle={() => setOpen((open) => ({ ...open, [`${list}/${rule.id}`]: !open[`${list}/${rule.id}`] }))} lit={lit(rule.id)} onLight={() => light(rule.id)} />
            ))}
          </ul>
          {/* Nothing is said about a story before its check has been heard from. */}
          {result && rules.length === 0 && <p className="text-muted-foreground px-[15px] py-4 text-[13px]">{none}</p>}
        </>
      )}
    </div>
  );
}

const Code = ({ children }: { children: string }) => <code className="border-border bg-muted rounded-sm border px-1 py-0.5 text-[12px]">{children}</code>;

function Note({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="text-muted-foreground px-5 py-8 text-center text-[13px]">
      <p className="text-foreground font-bold">{title}</p>
      <p className="mt-1">{children}</p>
    </div>
  );
}

const IMPACT = { minor: 'bg-secondary text-muted-foreground', moderate: 'bg-warning/20 text-warning-foreground', serious: 'bg-destructive/15 text-destructive', critical: 'bg-destructive/15 text-destructive' };

/**
 * A rule and the elements it has in this list. Closed it is a line: what the rule asks for, how
 * bad it is when it fails, and how many elements. Open it says what to do about it, and lists the
 * elements.
 */
function Rule({ rule, open, onToggle, lit, onLight }: { rule: A11yRule; open: boolean; onToggle: () => void; lit: boolean; onLight: () => void }) {
  return (
    <li className="border-border border-b" data-testid="a11y-rule" data-rule={rule.id}>
      <div className="flex items-center pr-2.5">
        <button type="button" aria-expanded={open} className="hover:bg-hover/50 flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-2 pr-2.5 pl-[15px] text-left text-[13px] outline-none focus-visible:shadow-[inset_3px_0_0_0_var(--ring)]" onClick={onToggle}>
          <ChevronSmallDownIcon className={cn('text-muted-foreground shrink-0 transition-transform', !open && '-rotate-90')} />
          <span className="min-w-0 flex-1">
            <span className="font-bold">{rule.help}</span> <code className="text-muted-foreground font-mono text-[12px]">{rule.id}</code>
          </span>
          {rule.impact && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] leading-none font-bold capitalize', IMPACT[rule.impact])}>{rule.impact}</span>}
          <span className="text-muted-foreground w-6 shrink-0 text-right tabular-nums" aria-label={`${rule.total} ${rule.total === 1 ? 'element' : 'elements'}`}>
            {rule.total}
          </span>
        </button>
        <Tool label={lit ? 'Hide highlight' : 'Highlight in the story'} active={lit}>
          <button type="button" onClick={onLight}>
            {lit ? <EyeCloseIcon /> : <EyeIcon />}
          </button>
        </Tool>
      </div>
      {open && (
        <div className="pr-[15px] pb-3 pl-[39px] text-[13px]">
          <p>
            {rule.description}.{' '}
            <a href={rule.helpUrl} target="_blank" rel="noreferrer" className="text-primary inline-flex items-center gap-1 no-underline hover:underline">
              How to fix it
              <ShareAltIcon className="size-2.5" />
            </a>
          </p>
          <ol className="mt-2 flex flex-col gap-2">
            {rule.nodes.map((node, index) => (
              <Element key={index} node={node} />
            ))}
          </ol>
          {rule.total > rule.nodes.length && <p className="text-muted-foreground mt-2">And {rule.total - rule.nodes.length} more elements.</p>}
        </div>
      )}
    </li>
  );
}

/** An element: where it is, and for a finding the element as it is written and what is wrong with it, in axe's words. */
function Element({ node }: { node: A11yNode }) {
  return (
    <li className="border-border bg-muted/50 rounded-md border px-2.5 py-2" data-testid="a11y-element">
      <code className="font-mono text-[12px] break-words">{node.target.join(' » ')}</code>
      {node.html && <pre className="text-muted-foreground mt-1 font-mono text-[12px] leading-5 break-words whitespace-pre-wrap">{node.html}</pre>}
      {node.summary && <p className="mt-1 leading-5 whitespace-pre-wrap">{node.summary}</p>}
    </li>
  );
}
