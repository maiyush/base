import { createLazyFileRoute } from '@tanstack/react-router'

import { GroupFormCreate } from './-components/form-create'

export const Route = createLazyFileRoute('/_private/groups/new')({
  component: GroupFormCreate,
})
