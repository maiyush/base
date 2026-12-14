import { createLazyFileRoute } from '@tanstack/react-router'

import { MetadataGroupDetail } from '../-components/detail'

export const Route = createLazyFileRoute(
  '/_private/user-metadata-groups/$groupId/',
)({
  component: MetadataGroupDetail,
})
