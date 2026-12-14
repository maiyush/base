import { createLazyFileRoute } from '@tanstack/react-router'

import { MenuFormEdit } from '../-components/form-edit'

export const Route = createLazyFileRoute('/_private/menus/$menuId/edit')({
  component: MenuFormEdit,
})
