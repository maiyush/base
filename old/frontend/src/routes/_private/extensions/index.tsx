import { createFileRoute } from '@tanstack/react-router'

import { extensionsQueryOptions } from '#/integrations/tanstack-query/queries/extension'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { ExtensionsPageSkeleton } from './-components/skeleton'
import { validateExtensionsSearch } from './-search'

export const Route = createFileRoute('/_private/extensions/')({
  validateSearch: validateExtensionsSearch,
  loader: ({ context }) =>
    context.queryClient.query({
      ...extensionsQueryOptions(),
      staleTime: 'static',
    }),
  pendingComponent: ExtensionsPageSkeleton,
  head: createRouteHead({ title: m.extensions_page_title }),
})
