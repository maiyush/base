import { createFileRoute } from '@tanstack/react-router'

import { activeExtensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tools/')({
  loader: ({ context }) =>
    context.queryClient.query({
      ...activeExtensionsQueryOptions(),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.tools_page_title }),
})
