import type React from 'react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import type { FieldType } from '#/lib/entity'
import { FIELD_TYPE } from '#/lib/entity'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse,
  WorkspaceRowShowResponse,
} from '@lowcodejs/shared'

import { TableRowCategoryCell } from './table-row-category-cell'
import { TableRowDateCell } from './table-row-date-cell'
import { TableRowDropdownCell } from './table-row-dropdown-cell'
import { TableRowEvaluationCell } from './table-row-evaluation-cell'
import { TableRowFieldGroupCell } from './table-row-field-group-cell'
import { TableRowFileCell } from './table-row-file-cell'
import { TableRowReactionCell } from './table-row-reaction-cell'
import { TableRowRelationshipCell } from './table-row-relationship-cell'
import { TableRowTextLongCell } from './table-row-text-long-cell'
import { TableRowTextShortCell } from './table-row-text-short-cell'
import { TableRowUserCell } from './table-row-user-cell'
import { TableRowUserGroupCell } from './table-row-user-group-cell'

/**
 * Where the cell shows. The LIST (table) and the card (card/mosaic) draw the
 * same cell per type; only the long text (truncated in the column) and the file
 * (thumbnail on the card) change. `nested` is the small table inside the record (group
 * items, linked ones): whole long text and file as on the LIST.
 */
export type FieldCellVariant = 'list' | 'card' | 'nested'

export type FieldCellProps = {
  readonly field: WorkspaceFieldShowResponse
  readonly row: WorkspaceRowShowResponse
  readonly tableSlug: string
  readonly variant: FieldCellVariant
}

type FieldCellRenderer = (props: FieldCellProps) => React.JSX.Element

/** The long text fits a LIST column; on the card it wraps. */
const TEXT_LONG_CLASS_BY_VARIANT: Record<FieldCellVariant, string | undefined> =
  {
    list: 'max-w-sm line-clamp-3',
    card: undefined,
    nested: undefined,
  }

/** The cell that only needs the field and the row. */
function fieldRowCell(
  Cell: React.ComponentType<{
    field: WorkspaceFieldShowResponse
    row: WorkspaceRowShowResponse
  }>,
): FieldCellRenderer {
  return function renderCell({ field, row }) {
    return (
      <Cell
        field={field}
        row={row}
      />
    )
  }
}

/** The cell that also saves (vote, group items): takes the table. */
function slugCell(
  Cell: React.ComponentType<{
    field: WorkspaceFieldShowResponse
    row: WorkspaceRowShowResponse
    tableSlug: string
  }>,
): FieldCellRenderer {
  return function renderCell({ field, row, tableSlug }) {
    return (
      <Cell
        field={field}
        row={row}
        tableSlug={tableSlug}
      />
    )
  }
}

const renderText = fieldRowCell(TableRowTextShortCell)
const renderDate = fieldRowCell(TableRowDateCell)
const renderUser = fieldRowCell(TableRowUserCell)

/**
 * The cell of each field type, by lookup and not by `switch`: a new type is one
 * line here, and the two screens that draw cells (LIST and card/mosaic) stop
 * each keeping its own copy. A missing type (HTML_CONTENT) falls back to the
 * `renderFieldCell` dash.
 */
export const FIELD_CELL_RENDERERS: Partial<
  Record<FieldType, FieldCellRenderer>
> = {
  [FIELD_TYPE.TEXT_SHORT]: renderText,
  [FIELD_TYPE.TEXT_LONG]: ({ field, row, variant }) => (
    <TableRowTextLongCell
      field={field}
      row={row}
      className={TEXT_LONG_CLASS_BY_VARIANT[variant]}
    />
  ),
  [FIELD_TYPE.DATE]: renderDate,
  [FIELD_TYPE.DROPDOWN]: fieldRowCell(TableRowDropdownCell),
  [FIELD_TYPE.CATEGORY]: fieldRowCell(TableRowCategoryCell),
  [FIELD_TYPE.RELATIONSHIP]: fieldRowCell(TableRowRelationshipCell),
  [FIELD_TYPE.FILE]: ({ field, row, variant }) => (
    <TableRowFileCell
      field={field}
      row={row}
      isCardOrMosaic={variant === 'card'}
    />
  ),
  [FIELD_TYPE.FIELD_GROUP]: slugCell(TableRowFieldGroupCell),
  [FIELD_TYPE.REACTION]: slugCell(TableRowReactionCell),
  [FIELD_TYPE.EVALUATION]: slugCell(TableRowEvaluationCell),
  [FIELD_TYPE.USER]: renderUser,
  [FIELD_TYPE.USER_GROUP]: fieldRowCell(TableRowUserGroupCell),
  [FIELD_TYPE.IDENTIFIER]: renderText,
  [FIELD_TYPE.CREATOR]: renderUser,
  [FIELD_TYPE.UPDATER]: renderUser,
  [FIELD_TYPE.CREATED_AT]: renderDate,
  [FIELD_TYPE.UPDATED_AT]: renderDate,
  [FIELD_TYPE.TRASHED_AT]: renderDate,
  [FIELD_TYPE.STATUS]: renderText,
}

/** The field cell, or the dash when the type has no cell. */
export function renderFieldCell(props: FieldCellProps): React.JSX.Element {
  const render = FIELD_CELL_RENDERERS[props.field.type]
  if (!render) return <span className="text-muted-foreground text-sm">-</span>
  return render(props)
}

/** The types the nested small table draws; the rest becomes a dash. */
const NESTED_CELL_TYPES = new Set<WorkspaceFieldShowResponse['type']>([
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
  FIELD_TYPE.RELATIONSHIP,
  FIELD_TYPE.FILE,
  FIELD_TYPE.USER,
  FIELD_TYPE.USER_GROUP,
  FIELD_TYPE.IDENTIFIER,
  FIELD_TYPE.CREATOR,
  FIELD_TYPE.UPDATER,
  FIELD_TYPE.CREATED_AT,
  FIELD_TYPE.UPDATED_AT,
])

/**
 * The cell of the nested tables (field group items, linked
 * records). No reaction/evaluation/group: those need the source table.
 */
export function NestedRowCell({
  field,
  row,
}: {
  readonly field: WorkspaceFieldShowResponse
  readonly row: WorkspaceRowShowResponse | null
}): React.JSX.Element {
  if (!row || !(field.slug in row) || !NESTED_CELL_TYPES.has(field.type)) {
    return <span className="text-muted-foreground text-sm">-</span>
  }
  return renderFieldCell({ field, row, tableSlug: '', variant: 'nested' })
}

/**
 * Nested table column width from `widthInList` (px), the same
 * semantics as the LIST `size`. Without a value, the column is sized by the content.
 */
function nestedColumnWidth(
  field: WorkspaceFieldShowResponse,
): string | undefined {
  if (!field.widthInList) return undefined
  return `${field.widthInList}px`
}

/**
 * The nested table (group items, linked records): one column per
 * field, the "Ações" column and the empty row. The rows come through `children`.
 */
export function NestedRowsTable({
  columnFields,
  isEmpty,
  empty,
  children,
}: {
  readonly columnFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly isEmpty: boolean
  /** What the empty row shows. */
  readonly empty: React.ReactNode
  readonly children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="w-full overflow-x-auto border rounded-md">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            {columnFields.map((field) => (
              <TableHead
                key={field._id}
                className="h-auto px-4 py-2 text-xs text-muted-foreground"
                style={{ width: nestedColumnWidth(field) }}
              >
                {field.name}
              </TableHead>
            ))}
            <TableHead className="h-auto w-20 px-4 py-2 text-xs text-muted-foreground">
              {m.common_actions()}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isEmpty && (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columnFields.length + 1}
                className="whitespace-normal"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
          {children}
        </TableBody>
      </Table>
    </div>
  )
}

/** A nested table row; clicking the actions does not open the row. */
export function NestedRowsTableRow({
  columnFields,
  row,
  onClick,
  actions,
}: {
  readonly columnFields: ReadonlyArray<WorkspaceFieldShowResponse>
  readonly row: WorkspaceRowShowResponse | null
  readonly onClick: () => void
  readonly actions: React.ReactNode
}): React.JSX.Element {
  return (
    <TableRow
      className="cursor-pointer"
      onClick={onClick}
    >
      {columnFields.map((field) => (
        <TableCell
          key={field._id}
          className="px-4 py-2 whitespace-normal"
        >
          <NestedRowCell
            field={field}
            row={row}
          />
        </TableCell>
      ))}
      <TableCell
        className="w-20 px-4 py-2"
        onClick={(e: React.MouseEvent<HTMLTableCellElement>): void =>
          e.stopPropagation()
        }
      >
        <div className="flex items-center gap-1">{actions}</div>
      </TableCell>
    </TableRow>
  )
}
