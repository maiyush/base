import {
  dynamicFilters,
  flag,
  page,
  perPage as perPageFilter,
  sortDirections,
} from '#/lib/list-search'
import type { RouteSearch } from '#/lib/list-search'

export type PrivateTablesSlugIndexSearch = RouteSearch<{
  page?: number
  perPage?: number
  trashed?: boolean
  /** Documents layout: the virtual "Favoritos" folder. */
  favorites?: boolean
}>

/**
 * The row list filters in the URL, checked by hand: the router's
 * `validateSearch` is synchronous and these parsers predate the Zod move, so they stay by hand (`docs/TASKS.md`).
 *
 * Every key is optional on the way out, so a navigation that filters nothing
 * needs no `search`. The page floor belongs to the consumer.
 *
 * `dynamicFilters` comes first because its keys are the slugs of the fields
 * the user configured (`?tipo=<id>`, `?data-de-inicio-initial=<data>`), which
 * cannot be declared here; the checked keys below win over any homonym.
 */
export const validateTableRowsSearch = (
  search: Partial<PrivateTablesSlugIndexSearch>,
): PrivateTablesSlugIndexSearch => ({
  ...dynamicFilters(search),
  page: page(search.page),
  perPage: perPageFilter(search.perPage),
  trashed: flag(search.trashed),
  favorites: flag(search.favorites),
  ...sortDirections(search),
})
