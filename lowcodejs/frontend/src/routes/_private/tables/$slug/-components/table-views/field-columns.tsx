import { Link, useParams, useRouter } from '@tanstack/react-router'
import type { ColumnDef } from '@tanstack/react-table'
import React from 'react'

import { DataTableColumnHeader } from '#/components/common/table'
import { Badge } from '#/components/ui/badge'
import { useFieldVisibility } from '#/hooks/use-table-permission'
import { cn } from '#/lib/cn'
import type { DataTableFeatures } from '#/lib/data-table-features'
import { FIELD_FORMAT, FIELD_TYPE } from '#/lib/entity'
import {
  headerSorterNativesLast,
  isListLayoutField,
} from '#/lib/layout-pickers'
import { readRows } from '#/lib/row-read'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowFieldValueResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableGroupResponse,
} from '@lowcodejs/shared'

import { renderFieldCell } from '../table-cells/field-cell-renderers'

const ROUTE_ID = '/_private/tables/$slug/'

// Minimum width of a field column, in px.
export const MIN_FIELD_COLUMN_SIZE = 120

// Resolves the first sub-record of a FIELD_GROUP value (`row[groupSlug]` is
// `Array<Row>`). The general listing shows only the first sub-record.
function resolveFirstSubRow(
  value: WorkspaceRowFieldValueResponse,
): WorkspaceRowShowResponse | null {
  const [first] = readRows(value)
  return first ?? null
}

// A group child field eligible to show as a column on the general listing.
function isEligibleGroupChildField(field: WorkspaceFieldShowResponse): boolean {
  return Boolean(
    field.showInParentList && field.visibleInParentList && !field.trashed,
  )
}

/**
 * Which fields become columns: the table ones and the group children marked to
 * go up to the listing.
 *
 * It gets `isFieldVisible` instead of calling the hook because the decision is the same
 * on both sides and needs to be testable without mounting a component — the group
 * child skipped the visibility binding, and the symptom was one extra column
 * for whoever could not see the field.
 */
export function collectColumnCandidates(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  groups: ReadonlyArray<WorkspaceTableGroupResponse> | undefined,
  isFieldVisible: (
    field: WorkspaceFieldShowResponse,
    context: 'list',
  ) => boolean,
): Array<ColumnCandidate> {
  // HTML_CONTENT is fixed form/detail content: on the list it has no
  // renderer (the cell came out "-") and became a column just for being a field.
  const candidates: Array<ColumnCandidate> = fields
    .filter((f) => isFieldVisible(f, 'list') && isListLayoutField(f))
    .map((field) => ({ field }))

  for (const group of groups ?? []) {
    for (const childField of group.fields ?? []) {
      // `isFieldVisible` on the child too: `showInParentList` is a layout
      // choice, and the visibility binding is a permission. Without this check the
      // field hidden from the actor came back as a listing column just for
      // being inside a group — the same field that, loose on the table, the
      // `filter` above already blocked.
      if (!isFieldVisible(childField, 'list')) continue
      if (!isListLayoutField(childField)) continue
      if (isEligibleGroupChildField(childField)) {
        candidates.push({ field: childField, parentGroup: group })
      }
    }
  }

  return candidates
}

function RenderCell({
  field,
  row,
  tableSlug,
}: {
  readonly field: WorkspaceFieldShowResponse
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
}): React.JSX.Element {
  if (!(field.slug in row)) {
    return <span className="text-muted-foreground text-sm">-</span>
  }

  return renderFieldCell({ field, row, tableSlug, variant: 'list' })
}

// A column candidate: a normal field (no parentGroup) or a group child
// field eligible for the general listing (parentGroup = the owner group).
type ColumnCandidate = {
  readonly field: WorkspaceFieldShowResponse
  readonly parentGroup?: WorkspaceTableGroupResponse
}

type UseFieldColumnsOptions = {
  readonly fields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly fieldOrder: Array<string>
  readonly tableSlug: string
  readonly canEditField: boolean
  readonly groups?: ReadonlyArray<WorkspaceTableGroupResponse>
  /** The first column becomes the record link (the LIST). */
  readonly linkFirstColumn?: boolean
}

/**
 * Types whose cell is plain text, with no `<a>` or `<button>` inside: only they
 * may sit inside the record link.
 */
const PLAIN_TEXT_TYPES = new Set<string>([
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.IDENTIFIER,
  FIELD_TYPE.CREATED_AT,
  FIELD_TYPE.UPDATED_AT,
])

function isPlainTextField(field: WorkspaceFieldShowResponse): boolean {
  if (!PLAIN_TEXT_TYPES.has(field.type)) return false
  // E-mail and URL become `<a>`; rich text may carry a link in the content.
  return (
    field.format !== FIELD_FORMAT.EMAIL &&
    field.format !== FIELD_FORMAT.URL &&
    field.format !== FIELD_FORMAT.RICH_TEXT
  )
}

/** A field that stores a number: aligns right, with fixed-width digits. */
function isNumericField(field: WorkspaceFieldShowResponse): boolean {
  if (field.type !== FIELD_TYPE.TEXT_SHORT) return false
  return (
    field.format === FIELD_FORMAT.INTEGER ||
    field.format === FIELD_FORMAT.DECIMAL
  )
}

export function useFieldColumns({
  fields,
  fieldOrder,
  tableSlug,
  canEditField,
  groups,
  linkFirstColumn = false,
}: UseFieldColumnsOptions): Array<
  ColumnDef<DataTableFeatures, WorkspaceRowShowResponse, unknown>
> {
  const router = useRouter()
  const { slug } = useParams({ from: ROUTE_ID })
  const { isFieldVisible } = useFieldVisibility()

  const candidates = collectColumnCandidates(fields, groups, isFieldVisible)

  const byOrder = headerSorterNativesLast(fieldOrder)
  const sorted = candidates.sort((a, b) => byOrder(a.field, b.field))

  return sorted.map(
    (
      { field, parentGroup },
      index,
    ): ColumnDef<DataTableFeatures, WorkspaceRowShowResponse, unknown> => {
      // Group child: the cell reads the group first sub-record.
      const rowOf = (
        row: WorkspaceRowShowResponse,
      ): WorkspaceRowShowResponse | null => {
        if (!parentGroup) return row
        return resolveFirstSubRow(row[parentGroup.slug])
      }
      const accessorFn = (
        row: WorkspaceRowShowResponse,
      ): WorkspaceRowFieldValueResponse | undefined => rowOf(row)?.[field.slug]

      let fieldOrderKey: string | undefined
      if (field.type !== FIELD_TYPE.FIELD_GROUP) {
        fieldOrderKey = `order-${field.slug}`
      }

      const isNumeric = !parentGroup && isNumericField(field)
      let headerAlign: 'start' | 'end' = 'start'
      if (isNumeric) headerAlign = 'end'

      const fieldSearch: { group?: string } = {}
      if (parentGroup) fieldSearch.group = parentGroup.slug
      let onTitleClick: (() => void) | undefined
      if (canEditField) {
        onTitleClick = (): void => {
          void router.navigate({
            to: '/tables/$slug/field/$fieldId',
            params: { fieldId: field._id, slug },
            search: fieldSearch,
          })
        }
      }

      return {
        id: field._id,
        accessorFn,
        meta: {
          label: resolveFieldLabel(field),
          field,
          orderKey: fieldOrderKey,
          // The first column is the one that carries the record link (below).
          primary: index === 0 && !parentGroup,
        },
        size: field.widthInList ?? undefined,
        // Column floor: the default `widthInList` is 10 (px), and with the table in
        // `table-fixed` each column ended up 20 px wide -- the headers
        // overlapped and one covered the other click.
        minSize: MIN_FIELD_COLUMN_SIZE,
        header: (): React.JSX.Element => {
          return (
            <DataTableColumnHeader
              title={resolveFieldLabel(field)}
              orderKey={fieldOrderKey}
              routeId={ROUTE_ID}
              canNavigate={canEditField}
              onTitleClick={onTitleClick}
              align={headerAlign}
            />
          )
        },
        cell: ({ row }): React.JSX.Element => {
          const cellRow = rowOf(row.original)
          let cell: React.JSX.Element = (
            <span className="text-muted-foreground text-sm">-</span>
          )
          if (cellRow) {
            cell = (
              <RenderCell
                field={field}
                row={cellRow}
                tableSlug={tableSlug}
              />
            )
          }
          // The first column carries the record link: the clickable row
          // (`onRowClick`) did not open by keyboard nor in a new tab. Only on the
          // types that draw plain text -- e-mail, URL, relationship and
          // the interactive ones already have their own `<a>`/`<button>`, and a link inside a
          // link is invalid HTML. Clicking the row stays as a shortcut.
          // No `aria-label`: the link name is the cell text itself
          // (the record title), and that is how the cell is found.
          if (
            linkFirstColumn &&
            index === 0 &&
            !parentGroup &&
            isPlainTextField(field)
          ) {
            cell = (
              <Link
                to="/tables/$slug/row/$rowId"
                params={{ slug: tableSlug, rowId: row.original._id }}
                data-testid="row-open-link"
                className="block min-w-0 rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                // The row also navigates on click: without stopping here, the
                // record opened twice (and Ctrl+click opened here and
                // in the new tab).
                onClick={(event) => event.stopPropagation()}
              >
                {cell}
              </Link>
            )
          }
          return (
            <div
              className={cn(
                'flex min-w-0 items-center gap-2',
                isNumeric && 'justify-end text-right tabular-nums',
              )}
            >
              {index === 0 && row.original.status === 'draft' && (
                <Badge variant="warning">{m.common_draft()}</Badge>
              )}
              <div className="min-w-0 flex-1">{cell}</div>
            </div>
          )
        },
      }
    },
  )
}
