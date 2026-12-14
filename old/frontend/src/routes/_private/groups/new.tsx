import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/groups/new')({
  pendingComponent: () => <FormShellSkeleton fields={3} />,
  staticData: { focus: true },
  head: createRouteHead({ title: m.groups_new_page_title }),
})
