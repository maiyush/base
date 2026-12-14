import { createLazyFileRoute } from '@tanstack/react-router'

import { TableFileImport } from '../-components/file-import'

export const Route = createLazyFileRoute('/_private/tables/import-file/')({
  component: TableFileImport,
})
