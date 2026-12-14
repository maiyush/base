import { createFileRoute } from '@tanstack/react-router'

import { requireCreateTable } from '#/lib/menu/require-area'
import { createRouteHead } from '#/lib/page-head'
import { m } from '#/paraglide/messages.js'

export const Route = createFileRoute('/_private/tables/import-file/')({
  staticData: { focus: true },
  beforeLoad: ({ context }) => requireCreateTable(context.queryClient),
  head: createRouteHead({
    title: m.tables_import_file_page_title,
    description: m.tables_import_file_page_description,
  }),
})
