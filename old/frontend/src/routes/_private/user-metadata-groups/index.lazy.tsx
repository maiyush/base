import { createLazyFileRoute } from '@tanstack/react-router'

import { MetadataGroupsList } from './-components/groups-list'

export const Route = createLazyFileRoute('/_private/user-metadata-groups/')({
  component: MetadataGroupsList,
})
