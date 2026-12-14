import { createLazyFileRoute } from '@tanstack/react-router'

import { GroupDetail } from '../-components/detail'

export const Route = createLazyFileRoute('/_private/groups/$groupId/')({
  component: GroupDetail,
})
