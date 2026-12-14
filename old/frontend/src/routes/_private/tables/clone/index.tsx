import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { AREA_CAPABILITY } from '#/lib/entity'
import {
  requireAreaCapability,
  requireCreateTable,
} from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tables/clone/')({
  pendingComponent: () => <FormShellSkeleton fields={3} />,
  staticData: { focus: true },
  // The two guards of `POST /tools/clone-table`: the tool capability
  // and the create table one.
  beforeLoad: ({ context }) => {
    requireCreateTable(context.queryClient)
    requireAreaCapability(context.queryClient, AREA_CAPABILITY.USE_CLONE_TABLE)
  },
  head: createRouteHead({ title: m.tables_clone_page_title }),
})
