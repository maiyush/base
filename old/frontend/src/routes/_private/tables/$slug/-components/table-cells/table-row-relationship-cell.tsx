import { useQuery } from '@tanstack/react-query'

import { Badge } from '#/components/ui/badge'
import { useWorkspaceSlug } from '#/hooks/use-workspace-slug'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import { workspaceHref } from '#/lib/menu/menu-access-permissions'
import { resolveRelationshipLabel } from '#/lib/relationship-label'
import { readList, readRows } from '#/lib/row-read'
import { isManagedRelationship } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowBadgeList } from './table-row-badge-list'

type RelationshipItem = {
  readonly _id: string
  readonly label: string
  readonly tableSlug: string | null
}

type TableRowRelationshipCellProps = {
  readonly row: WorkspaceRowShowResponse
  readonly field: WorkspaceFieldShowResponse
}

// 'manage' mode (internal tables): count badge. 'select' mode (default,
// multi-select): labels (chips) of the linked ones, through "Rótulo"/composer.
export function TableRowRelationshipCell({
  field,
  row,
}: TableRowRelationshipCellProps): React.JSX.Element {
  const relConfig = field.relationship
  const workspace = useWorkspaceSlug()
  const isManage = isManagedRelationship(field)
  const relatedTable = useQuery(tableQueryOptions(relConfig?.table?.slug ?? ''))

  const raw = row[field.slug]
  const total = readList(raw).length

  const countBadge = (
    <Badge
      data-slot="table-row-relationship-cell"
      data-testid="relationship-cell"
      variant="secondary"
    >
      {m.tables_table_row_relationship_cell_records({ count: total })}
    </Badge>
  )

  if (isManage) return countBadge

  const tableSlug = relConfig?.table?.slug ?? null
  const relatedFields = relatedTable.data?.fields

  // Only what arrived populated becomes a chip. The raw value is the linked ObjectId,
  // and the `String(item)` fallback painted 24-character hex on the grid -- the
  // case of the reverse relationship (Categorias -> Produtos), which arrives
  // unpopulated. With none populated, the count says what there is without exposing the id.
  const values: Array<RelationshipItem> = []
  for (const item of readRows(raw)) {
    values.push({
      _id: String(item._id ?? ''),
      label: resolveRelationshipLabel(item, relConfig, relatedFields),
      tableSlug,
    })
  }

  if (values.length === 0 && total > 0) return countBadge

  return (
    <TableRowBadgeList
      data-slot="table-row-relationship-cell"
      data-testid="relationship-cell"
      values={values}
      getKey={(item) => item._id}
      renderLabel={(item) => {
        if (item.tableSlug && item._id) {
          return (
            <a
              // Opens in another tab: the `/w/<workspace>` prefix makes the link
              // work outside the active workspace (copied link, swapped cookie).
              href={workspaceHref(
                workspace,
                `/tables/${item.tableSlug}/row/${item._id}`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {item.label}
            </a>
          )
        }
        return item.label
      }}
    />
  )
}
