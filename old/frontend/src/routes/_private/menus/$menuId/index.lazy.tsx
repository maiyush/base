import { createLazyFileRoute } from '@tanstack/react-router'

import { MenuDetail } from '../-components/detail'

export const Route = createLazyFileRoute('/_private/menus/$menuId/')({
  component: MenuDetail,
})
