import { useQuery } from '@tanstack/react-query'
import { getRouteApi } from '@tanstack/react-router'

import { DataTableEmpty } from '#/components/common/table'
import { useTablePermission } from '#/hooks/use-table-permission'
import { tableQueryOptions } from '#/integrations/tanstack-query/queries/table'
import type { DocBlock } from '#/lib/document-helpers'
import { getRowLeafId } from '#/lib/document-helpers'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceRowShowResponse } from '@lowcodejs/shared'

import { DocumentAddRowLink, DocumentHeadingRow } from './document-heading-row'
import { DocumentRow, DocumentRowHeading } from './document-row'

const route = getRouteApi('/_private/tables/$slug/')

type DocumentMainProps = {
  readonly rows: ReadonlyArray<WorkspaceRowShowResponse>
  readonly total: number
  readonly filterLabel?: string | null
  readonly blocks: ReadonlyArray<DocBlock>
  readonly getIndentPx: (row: WorkspaceRowShowResponse) => number
  readonly getLeafLabel: (row: WorkspaceRowShowResponse) => string | null
  readonly getHeadingLevel: (row: WorkspaceRowShowResponse) => number
  readonly categorySlug: string
  readonly selectedCategoryId?: string | null
}

export function DocumentMain({
  rows,
  total,
  filterLabel,
  blocks,
  getIndentPx,
  getLeafLabel,
  getHeadingLevel,
  categorySlug,
  selectedCategoryId,
}: DocumentMainProps): React.JSX.Element {
  const { slug } = route.useParams()

  const table = useQuery(tableQueryOptions(slug))
  const permission = useTablePermission(table.data)

  return (
    <main
      data-slot="document-main"
      data-testid="document-main"
      className="p-4 w-full"
    >
      <div className="no-print mb-3 flex flex-wrap items-center gap-3 pr-10">
        <div className="text-sm text-muted-foreground">
          {m.views_document_main_showing()}{' '}
          <span className="font-medium text-foreground">{rows.length}</span>{' '}
          {m.views_document_main_of()}{' '}
          <span className="font-medium text-foreground">{total}</span>
        </div>

        {filterLabel && (
          <div className="text-sm">
            {m.views_document_main_filter()}{' '}
            <span className="font-medium">{filterLabel}</span>
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <div>
          {rows.map((row, index) => {
            let prevLeafId: string | null = null
            const prevRow = rows[index - 1]
            if (prevRow) {
              prevLeafId = getRowLeafId(prevRow, categorySlug)
            }
            const leafId = getRowLeafId(row, categorySlug)
            const showHeading = leafId !== prevLeafId

            return (
              <DocumentRow
                key={row._id}
                row={row}
                blocks={blocks}
                indentPx={getIndentPx(row)}
                leafLabel={getLeafLabel(row)}
                headingLevel={getHeadingLevel(row)}
                categorySlug={categorySlug}
              >
                {showHeading && <DocumentRowHeading />}
              </DocumentRow>
            )
          })}
        </div>
      )}
      {rows.length === 0 && (
        <div>
          {filterLabel && selectedCategoryId && (
            <DocumentHeadingRow
              id={`sec-${selectedCategoryId}`}
              level={2}
              actions={
                permission.can('CREATE_ROW') && (
                  <DocumentAddRowLink slug={slug} />
                )
              }
            >
              {filterLabel}
            </DocumentHeadingRow>
          )}
          <DataTableEmpty
            message={m.views_document_main_no_record_found_filter_clear()}
          />
        </div>
      )}
    </main>
  )
}
