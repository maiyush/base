import { createLazyFileRoute } from '@tanstack/react-router'

import { MetadataGroupFormEdit } from '../-components/form-edit'

export const Route = createLazyFileRoute(
  '/_private/user-metadata-groups/$groupId/edit',
)({
  component: MetadataGroupFormEdit,
})
