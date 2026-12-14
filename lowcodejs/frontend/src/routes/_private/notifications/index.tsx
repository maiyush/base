import { createFileRoute } from '@tanstack/react-router'

import { notificationsQueryOptions } from '#/integrations/tanstack-query/queries/notification'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

import { NotificationsSkeleton } from './-components/notifications-skeleton'
import { notificationListParams, validateNotificationsSearch } from './-search'

export const Route = createFileRoute('/_private/notifications/')({
  pendingComponent: NotificationsSkeleton,
  validateSearch: validateNotificationsSearch,
  loaderDeps: ({ search }) => notificationListParams(search),
  loader: ({ context, deps }) =>
    context.queryClient.query({
      ...notificationsQueryOptions(deps),
      staleTime: 'static',
    }),
  head: createRouteHead({ title: m.notifications_page_title }),
})
