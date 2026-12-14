import { createLazyFileRoute } from '@tanstack/react-router'

import { GroupFormEdit } from '../-components/form-edit'

export const Route = createLazyFileRoute('/_private/groups/$groupId/edit')({
  component: GroupFormEdit,
})
