import { createLazyFileRoute } from '@tanstack/react-router'

import { MenuFormCreate } from './-components/form-create'

export const Route = createLazyFileRoute('/_private/menus/new')({
  component: MenuFormCreate,
})
