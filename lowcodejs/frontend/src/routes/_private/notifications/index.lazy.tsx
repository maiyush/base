import { createLazyFileRoute } from '@tanstack/react-router'

import { NotificationsView } from './-components/view'

export const Route = createLazyFileRoute('/_private/notifications/')({
  component: NotificationsView,
})
