// An addon's manager entry, and how the manager puts every entry together. The entries are
// modules of the manager's own graph, linked on the user's machine: each is plain imports of its
// components, and the router and the toolbar are made from them on the server and in the browser
// alike, so the tabs and the tools are in the first HTML.
import type { ComponentType, ReactNode } from 'react';

import type { FactFields, IconName, Json, ReportDef, StoryId, Tool } from '../shared/contracts.ts';
import type { LoaderArgs } from './router.tsx';

/** A route's loader: it asks for what its component reads, before anything is shown, on the server as in the browser. */
export type Loader = (args: LoaderArgs) => unknown;

/** What a panel or a page shows: a component of the manager's React, without props. */
export type Component = () => ReactNode;

/** An icon of a tool: a component, as `@storybook/icons` exports them, or a name of the manager's icon set. */
export type ToolIcon = IconName | ComponentType<{ className?: string }>;

/**
 * A panel under a story's canvas. `name` says which panel is open in the manager's URL, `title` is
 * its tab.
 *
 * What its tab says after the title, whichever panel is open, comes from one of two places.
 * `fact`: the panel is about that fact of the story's run. Its tab shows the fact's `status` and
 * `count`, and the test widget and the menu of a story list the panel by it. `badge`: a panel that
 * has no fact draws what its tab says itself, from what the page already has (a `TabBadge`). It has
 * no loader: a tab costs no request.
 */
export type ManagerPanel = {
  name: string;
  title: string;
  component: Component;
  loader?: Loader;
} & ({ fact?: ReportDef<FactFields>; badge?: never } | { fact?: never; badge?: Component });
/** A page of its own, next to a story's. `path` is from the base, in the router's words: `docs/$docsId`. */
export type ManagerPage = { path: string; component: Component; loader?: Loader };
/**
 * A tool in the toolbar: data (see `Tool` in the contracts), with an icon that is a component, which
 * the toolbar draws as a switch or a menu; or code, a component that draws itself there, as
 * Storybook's own tools and an addon's are. The core's background and viewport are code: what they
 * offer is the open story's parameters. Code says who reads its value as data does, and gets the
 * story that is open, if one is.
 */
export type ManagerTool = Tool<ToolIcon> | CodeTool;
export type CodeTool = {
  name: string;
  reader: 'story' | 'manager';
  /**
   * `storyId`: the story whose parameters it offers, the open one or a docs page's first.
   * `locked`: what the open story sets its global to itself, if it does. It then shows that, locked.
   */
  component: ComponentType<{ storyId?: StoryId; locked?: Json }>;
};

/** What an addon brings to the manager. Every part is optional. */
export type ManagerAddon = {
  panels?: ManagerPanel[];
  pages?: ManagerPage[];
  tools?: ManagerTool[];
};

/**
 * An addon's manager entry: the default export of the module its Node half names as `manager`.
 *
 *     import { defineManagerAddon } from 'turbobook/manager';
 *     import PerfPanel, { loader } from './panel.tsx';
 *     export default defineManagerAddon({ panels: [{ name: 'perf', title: 'Performance', component: PerfPanel, loader }] });
 */
export const defineManagerAddon = (addon: ManagerAddon): ManagerAddon => addon;

/**
 * The brand at the top of the sidebar, Storybook's `brandTitle`, `brandUrl`, `brandImage` and
 * `brandTarget` without the prefix. With an image, the image, whose text is the title; with a title
 * alone, the title as text; with neither, Turbobook's own. `url` is where it leads, the manager's
 * home when it is not given; a link elsewhere opens in a new tab, unless `target` says otherwise.
 */
export type Brand = { title?: string; url?: string; image?: string; target?: string };

/** What a project gives its manager: the default export of its manager file. */
export type ManagerConfig = { brand?: Brand };

/**
 * A project's manager file, `.turbobook/manager.tsx`, as Storybook's `manager.ts`: its default export.
 * Its named exports are its docs components. The file is in the manager's graph, and the server
 * renders every page with it, so the brand is in the first HTML; it runs on the server too, so it
 * must not touch `window` when it is imported.
 *
 *     import { defineManager } from 'turbobook/manager';
 *     import logo from './logo.svg';
 *     export default defineManager({ brand: { title: 'Acme UI', url: 'https://acme.dev', image: logo } });
 */
export const defineManager = (config: ManagerConfig): ManagerConfig => config;

/** The manager entries of a project, as the link writes them: each with the name of its addon, the core's first. `names`: every addon, also those without a manager entry. */
export type Linked = { names: string[]; addons: { name: string; manager: ManagerAddon }[] };

/** A panel as the router's context has it: the kind of its fact, and what its tab draws after its title. */
export type Panel = { name: string; title: string; fact?: string; badge?: Component };

/**
 * Every entry as one: the panels in the order of their tabs, the pages, and the tools. Two addons
 * that want the same thing stop it, with a message that names both: a panel's name, a page's
 * path, a tool's name. A panel may show a fact of any addon of the project, and of no other: a
 * report starts with the name of the addon that makes it. The server checks this once, when it
 * loads a link: a link that fails it does not start the server.
 */
export function linkAddons({ names, addons }: Linked) {
  const taken = new Map<string, string>();
  const claim = (addon: string, what: string, key: string) => {
    const other = taken.get(`${what} ${key}`);
    if (other === addon) throw new Error(`The addon "${addon}" has two ${what}s ${key}.`);
    if (other !== undefined)
      throw new Error(
        `The addons "${other}" and "${addon}" both have a ${what} ${key}. A ${what} is the whole project's, so one of them has to give way.`,
      );
    taken.set(`${what} ${key}`, addon);
  };
  const panels: (ManagerPanel & { addon: string })[] = [];
  const pages: (ManagerPage & { addon: string })[] = [];
  const tools: ManagerTool[] = [];
  for (const { name, manager } of addons) {
    for (const panel of manager.panels ?? []) {
      claim(name, 'panel', `named "${panel.name}"`);
      const fact = panel.fact?.kind;
      const owner = fact?.split('/')[0];
      if (owner !== undefined && !names.includes(owner))
        throw new Error(
          `The panel "${panel.name}" of the addon "${name}" shows the fact "${fact}", and no addon is named "${owner}". A report starts with the name of the addon that makes it.`,
        );
      panels.push({ ...panel, addon: name });
    }
    for (const page of manager.pages ?? []) {
      claim(name, 'page', `at "${page.path}"`);
      pages.push({ ...page, addon: name });
    }
    for (const tool of manager.tools ?? []) {
      claim(name, 'tool', `named "${tool.name}"`);
      tools.push(tool);
    }
  }
  return { panels, pages, tools };
}
