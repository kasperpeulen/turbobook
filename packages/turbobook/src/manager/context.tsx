import type { QueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';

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
  /** The query the server rendered. A file of a static build is the same for every query. */
  search: string;
  assets: Assets;
};

/** A panel under a story: its tab, and the kind of the fact whose status and count the tab shows. */
export type Panel = { path: string; title: string; fact?: string };

/**
 * The modules of docs components the manager links: each module's exports, by the name a docs page
 * knows the module by (its path from the project's root: `.turbobook/manager.tsx`).
 */
export type DocsComponents = Record<string, Record<string, unknown>>;

/** The router's context: what every loader is handed, and every component can ask for. */
export type Context = { queryClient: QueryClient; panels: Panel[]; page: Page; components: DocsComponents };

/** The router knows its routes only when it runs, so its own types do not say what its context is. This is the one place that does. */
const useContext = () => useRouter().options.context as Context;

/** What the page that is open was made with. */
export const usePage = (): Page => useContext().page;

/** The docs components the manager links (`DocsComponents`). */
export const useDocsComponents = (): DocsComponents => useContext().components;

/** The panels there are, and where the manager is served. */
export function useManager(): { panels: Panel[]; basename: string } {
  const { panels, page } = useContext();
  return { panels, basename: page.basename };
}
