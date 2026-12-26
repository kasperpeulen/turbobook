import { createServerFn } from '@tanstack/react-start';
import { getCookie } from '@tanstack/react-start/server';

/** Who is logged in: an example, so it is only a name in a cookie. */
export const getViewer = createServerFn().handler(() => getCookie('viewer') ?? null);
