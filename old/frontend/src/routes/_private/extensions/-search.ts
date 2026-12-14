import { choice, list, withExtra } from '#/lib/list-search'

/**
 * The extension list filters in the URL, checked by hand: the router's `validateSearch`
 * is synchronous and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`). Every key is
 * optional on the way out, so a navigation that filters nothing needs no
 * `search`. The page floor belongs to the consumer.
 */
export const validateExtensionsSearch = withExtra([] as const, (params) => ({
  type: list(params.type),
  status: choice(params.status, ['enabled', 'disabled'] as const),
  view: choice(params.view, ['gallery', 'table'] as const),
}))
