import { createFileRoute } from '@tanstack/react-router'

import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { findExtension } from '#/lib/extensions-registry'
import { buildRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/e/$package/$id/')({
  loader: ({ context }) =>
    context.queryClient.query({
      ...activeExtensionsQueryOptions(),
      staleTime: 'static',
    }),
  // The tab title is the module name ("Dashboard", "Senhas"), not the
  // generic "Modulo": that is how the tab is recognized. Outside the active list the
  // screen is the `ExtensionEntryPage` "not found", and the tab says the same.
  head: (ctx) => {
    const extension = findExtension(
      ctx.loaderData ?? [],
      ctx.params.package,
      ctx.params.id,
    )
    return buildRouteHead(ctx, {
      title: extension?.name ?? m.common_not_found_title(),
    })
  },
})
