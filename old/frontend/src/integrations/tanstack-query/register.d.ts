/*
  TanStack Query augmentation. It lives in a `.d.ts` because declaration merging
  requires `interface` (a language limit), and the ESLint `.d.ts` override is
  where the ruler allows it (`_standards/tooling.md` §4).
*/
import type { HTTPError } from './http'

/**
 * Every failure path of `request` throws `HTTPError`, so the library default `Error`
 * poorly describes what reaches a mutation `onError` and a query `error`. With this,
 * `.status` and `.errors` are visible without `instanceof` on
 * every screen, and without repeating the generic on every call.
 *
 * It is a compile-time promise, not a runtime one: a throw that does not come from
 * `request` (a bug, a `TypeError`) still reaches the callbacks typed as
 * `HTTPError` without being one. That is why the QueryClient `retry` and the router
 * `defaultErrorComponent` keep the `instanceof`.
 */
declare module '@tanstack/react-query' {
  interface Register {
    defaultError: HTTPError
  }
}
