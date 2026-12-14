import { createLazyFileRoute } from '@tanstack/react-router'

import { ProfileDetail } from './-components/detail'

export const Route = createLazyFileRoute('/_private/profile/')({
  component: ProfileDetail,
})
