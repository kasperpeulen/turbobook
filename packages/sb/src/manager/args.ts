import { useSearchParams } from 'react-router';

export type ArgOverrides = Record<string, unknown>;

export const readArgs = (search: URLSearchParams): ArgOverrides => {
  try {
    return JSON.parse(search.get('args') ?? '{}');
  } catch {
    return {};
  }
};

/**
 * The args the user changed, kept in the URL. Setting one is a navigation: the URL changes,
 * the routes render again, and the story frame is told its new URL.
 */
export function useArgs() {
  const [search, setSearch] = useSearchParams();
  const write = (update: (args: ArgOverrides) => ArgOverrides) =>
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        const args = update(readArgs(next));
        if (Object.keys(args).length > 0) next.set('args', JSON.stringify(args));
        else next.delete('args');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  return {
    args: readArgs(search),
    setArg: (name: string, value: unknown) => write((args) => ({ ...args, [name]: value })),
    resetArgs: () => write(() => ({})),
  };
}
