import type React from 'react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import { FILE_IMPORT_PREVIEW_ROWS } from '#/lib/constant'
import { m } from '#/paraglide/messages.js'

type FileImportPreviewProps = {
  /** Header already resolved. The ignored column stays in the list, faded. */
  readonly columns: ReadonlyArray<{ name: string; included: boolean }>
  readonly rows: ReadonlyArray<Array<string>>
  /** Column open in the step 3 panel, highlighted in the table. */
  readonly highlightIndex?: number | null
}

/**
 * The file first rows, as a table.
 *
 * It is raw `ui/table` and not `DataTable`: here there is no typed column nor row with
 * identity — they are `string[][]` coming from the parser, and `DataTable` would require a
 * column definition per position to deliver nothing beyond what a
 * `<table>` already delivers.
 */
export function FileImportPreview({
  columns,
  rows,
  highlightIndex = null,
}: FileImportPreviewProps): React.JSX.Element {
  const visible = rows.slice(0, FILE_IMPORT_PREVIEW_ROWS)

  return (
    <div
      data-slot="file-import-preview"
      data-testid="file-import-preview"
      className="min-w-0 overflow-auto rounded-md border"
    >
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column, index) => (
              <TableHead
                key={`${column.name}-${index}`}
                data-excluded={!column.included || undefined}
                data-highlighted={index === highlightIndex || undefined}
                className="whitespace-nowrap data-excluded:text-muted-foreground/50 data-excluded:line-through data-highlighted:bg-primary/10 data-highlighted:text-foreground"
              >
                {column.name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((row, rowIndex) => (
            <TableRow key={rowIndex}>
              {columns.map((column, columnIndex) => (
                <TableCell
                  key={columnIndex}
                  data-excluded={!column.included || undefined}
                  data-highlighted={columnIndex === highlightIndex || undefined}
                  className="max-w-70 truncate data-excluded:text-muted-foreground/40 data-highlighted:bg-primary/5"
                  title={row[columnIndex]}
                >
                  {row[columnIndex]}
                </TableCell>
              ))}
            </TableRow>
          ))}

          {visible.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={Math.max(columns.length, 1)}
                className="text-center text-sm text-muted-foreground"
              >
                {m.tables_file_import_preview_file_has_no_data_rows()}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
