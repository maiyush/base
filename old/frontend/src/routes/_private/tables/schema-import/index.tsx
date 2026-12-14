import { createFileRoute } from '@tanstack/react-router'

import { requireCreateTable } from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tables/schema-import/')({
  staticData: { focus: true },
  beforeLoad: ({ context }) => requireCreateTable(context.queryClient),
  head: createRouteHead({
    title: m.tables_schema_import_page_title,
    description: m.tables_schema_import_page_description,
  }),
})
