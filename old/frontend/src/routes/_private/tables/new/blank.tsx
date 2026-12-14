import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { requireCreateTable } from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tables/new/blank')({
  pendingComponent: () => <FormShellSkeleton fields={4} />,
  staticData: { focus: true },
  beforeLoad: ({ context }) => requireCreateTable(context.queryClient),
  head: createRouteHead({ title: m.tables_new_page_title }),
})
