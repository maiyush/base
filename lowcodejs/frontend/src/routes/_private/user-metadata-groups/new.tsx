import { createFileRoute } from '@tanstack/react-router'

import { FormShellSkeleton } from '#/components/common/form-shell'
import { requireMaster } from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/user-metadata-groups/new')({
  pendingComponent: () => <FormShellSkeleton fields={3} />,
  staticData: { focus: true },
  beforeLoad: ({ context }) => requireMaster(context.queryClient),
  head: createRouteHead({ title: m.user_metadata_groups_new_page_title }),
})
