import { createFileRoute } from '@tanstack/react-router'

import { MetaRowsDetailSkeleton } from '#/components/common/meta-row'
import { NotFoundPage } from '#/components/common/not-found-page'
import { logQueryOptions } from '#/integrations/tanstack-query/queries/logger'
import { loadOrNotFound } from '#/lib/load-or-not-found'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/logs/$logId/')({
  staticData: { focus: true },
  notFoundComponent: NotFoundPage,
  loader: ({ context, params }) => {
    // `query()` and not `prefetchQuery`: the first returns the data **and
    // propagates the error**; the second swallows both. The 404 becomes the "not
    // found" screen — an id that does not exist in the URL is not a system failure —, and the
    // rest goes up to `defaultErrorComponent`.
    return loadOrNotFound(
      context.queryClient.query({
        ...logQueryOptions(params.logId),
        staleTime: 'static',
      }),
    )
  },
  pendingComponent: () => <MetaRowsDetailSkeleton rows={6} />,
  head: createRouteHead({ title: m.logs_detail_page_title }),
})
