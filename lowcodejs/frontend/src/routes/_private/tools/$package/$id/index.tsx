import { createFileRoute } from '@tanstack/react-router'

import { extensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { findExtension } from '#/lib/extensions-registry'
import { rawFilters } from '#/lib/list-search'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tools/$package/$id/')({
  // Passes the whole query to the tool: each tool decides what it accepts
  // (paginated listing, `view`, the focused record id) and coerces by hand, as
  // the listings do with `withExtra`. Without this the tool URL does not
  // survive F5 nor become a link. `rawFilters` and not passthrough: an
  // `unknown` here would enter the `useSearch({ strict: false })` union of the whole
  // app and break TrashButton, filters and the table views.
  validateSearch: rawFilters,
  loader: ({ context }) =>
    context.queryClient.query({
      ...extensionsQueryOptions(),
      staleTime: 'static',
    }),
  // The tool name, not "Ferramenta" on all six tabs.
  head: ({ loaderData, matches, params }) =>
    buildRouteHead(
      { matches },
      {
        title:
          findExtension(loaderData ?? [], params.package, params.id)?.name ??
          m.extensions_type_tool(),
      },
    ),
})
