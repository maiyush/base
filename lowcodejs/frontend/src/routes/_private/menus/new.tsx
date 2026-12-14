import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/menus/new')({
  pendingComponent: () => <FormShellSkeleton fields={4} />,
  staticData: { focus: true },
  head: createRouteHead({ title: m.menus_new_page_title }),
})
