import type { NavigateOptions } from '@tanstack/react-router'

import { choice, withExtra } from '#/lib/list-search'

export const VIEWS = ['list', 'edit', 'mapping'] as const
export type BpmView = (typeof VIEWS)[number]

/**
 * The tool query, coerced by hand from what the router delivers
 * (the `/tools/$package/$id` route `validateSearch` is passthrough). The four
 * list filters come from the same helper as every paginated screen; `view` and
 * `process` belong to this tool.
 */
export const readSearch = withExtra(['process'] as const, (params) => ({
  view: choice(params.view, VIEWS),
}))

export type BpmSearch = ReturnType<typeof readSearch>

export const ROUTE_ID = '/_private/tools/$package/$id/'

/** The route path, for `navigate`; the id above is for `useSearch` and headers. */
const TO = '/tools/$package/$id'

const PARAMS = { package: 'core', id: 'bpm-modeler' } as const

/** Navigation inside the tool: always the same route, only the query changes. */
export function toView(view: BpmView, process?: string): NavigateOptions {
  const search: Record<string, string | number> = {}
  if (view !== 'list') search.view = view
  if (process) search.process = process
  return { to: TO, params: PARAMS, search }
}
