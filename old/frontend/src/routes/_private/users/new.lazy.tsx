import { createLazyFileRoute } from '@tanstack/react-router'

import { UserFormCreate } from './-components/form-create'

export const Route = createLazyFileRoute('/_private/users/new')({
  component: UserFormCreate,
})
