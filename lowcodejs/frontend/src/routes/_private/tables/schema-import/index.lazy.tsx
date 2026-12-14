import { createLazyFileRoute } from '@tanstack/react-router'

import { TableSchemaImport } from '../-components/schema-import'

export const Route = createLazyFileRoute('/_private/tables/schema-import/')({
  component: TableSchemaImport,
})
