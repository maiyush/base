/*
  TanStack Router augmentation. It lives in a `.d.ts` because declaration merging
  requires `interface` (a language limit), and the ESLint `.d.ts` override is
  where the ruler allows it (`_standards/tooling.md` §4).
*/
import type { getRouter } from '#/router'

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }

  interface StaticDataRouteOption {
    /**
     * Focus mode: the route asks for the collapsed sidebar (detail, form, table
     * view). `_private/layout.tsx` reads it through `useMatches` and collapses only the
     * effective state; the user preference (cookie) stays intact and
     * comes back when they leave the route, by any path.
     */
    focus?: boolean
  }

  interface HistoryState {
    /**
     * Reading the record was requested (leaving edit, relationship link,
     * friendly slug, the old `?mode=view`): the detail does not reopen the
     * creator's own draft form. History state, not a
     * search param, because it is not the record's address (doc:
     * guide/navigation, `state`).
     */
    rowView?: boolean
    /**
     * The e-mail of the password recovery, from the request step to the code
     * step. History state, and not a search param, so the address does not
     * land in the browser history or in a `Referer`.
     */
    recoveryEmail?: string
  }
}
