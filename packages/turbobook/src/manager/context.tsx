import type { QueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';

import type { Brand, ManagerTool, Panel } from './addon.ts';

export type { Panel };

/** What a page asks the browser for, as URLs. */
export type Assets = {
  /** The page's one script. */
  entry: string;
  /** Every other module the page's routes need, so the browser fetches them next to the entry. */
  modules: string[];
  /** The stylesheets and the fonts the first paint needs. */
  styles: string[];
  fonts: string[];
};

/**
 * What a page is made with. The server writes it into the page (`window.__turbobook`), and the browser
 * starts from it, so the two render the same.
 */
export type Page = {
  /** Where the manager is served, without a trailing slash. */
  basename: string;
  /**
   * Set when a server stays around to say what changed (dev): the epoch of its change signal, and
   * the place the signal was at when this page was made. A static build has no server.
   */
  live: false | { epoch: string; at: number };
  /**
   * The URL the server rendered, its path (with the base) and its query. A file of a static
   * build answers more than that one: every query of its path, and `404.html` every address that
   * has no file of its own.
   */
  url: string;
  assets: Assets;
};

/**
 * The modules of docs components the manager links: each module's exports, by the name a docs page
 * knows the module by (its path from the project's root: `.turbobook/manager.tsx`).
 */
export type DocsComponents = Record<string, Record<string, unknown>>;

/** The router's context: what every loader is handed, and every component can ask for. `tools`: those of the core and the addons, from their manager entries. */
export type Context = {
  queryClient: QueryClient;
  panels: Panel[];
  tools: ManagerTool[];
  page: Page;
  components: DocsComponents;
  /** The project's brand, from its manager file (`defineManager`). */
  brand?: Brand;
};

/** The router knows its routes only when it runs, so its own types do not say what its context is. This is the one place that does. */
const useContext = () => useRouter().options.context as Context;

/** What the page that is open was made with. */
export const usePage = (): Page => useContext().page;

/** The project's brand, if its manager file gives one. */
export const useBrand = (): Brand | undefined => useContext().brand;

/** The name a page's title ends with: the brand's, or Turbobook's. */
export const useBrandName = (): string => useContext().brand?.title ?? 'Turbobook';

/** The docs components the manager links (`DocsComponents`). */
export const useDocsComponents = (): DocsComponents => useContext().components;

/** The panels and the tools of the core and the addons, and where the manager is served. */
export function useManager(): { panels: Panel[]; tools: ManagerTool[]; basename: string } {
  const { panels, tools, page } = useContext();
  return { panels, tools, basename: page.basename };
}
