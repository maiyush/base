import { createLazyFileRoute } from '@tanstack/react-router'

import { MetadataGroupFormCreate } from './-components/form-create'

export const Route = createLazyFileRoute('/_private/user-metadata-groups/new')({
  component: MetadataGroupFormCreate,
})
