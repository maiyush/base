import { CheckCircleIcon, WarningIcon } from '@phosphor-icons/react'
import React from 'react'

import { Alert, AlertDescription } from '#/components/ui/alert'
import { ScrollArea } from '#/components/ui/scroll-area'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table'
import type { CsvImportCompletedEvent } from '#/integrations/tanstack-query/queries/row'
import { m } from '#/paraglide/messages.js'

type CsvImportResultProps = {
  readonly result: Pick<
    CsvImportCompletedEvent,
    'imported' | 'skipped' | 'errors' | 'ignoredColumns'
  >
}

/**
 * CSV import outcome: how many rows got in, how many were left out
 * and why. The rejected row vanished without warning, and the import "did nothing".
 */
export function CsvImportResult({
  result,
}: CsvImportResultProps): React.JSX.Element {
  const errors = result.errors ?? []
  const ignoredColumns = result.ignoredColumns ?? []
  const hidden = result.skipped > 0 && errors.length === 0

  return (
    <div className="flex flex-col gap-3">
      <Alert
        variant="success"
        role="status"
      >
        <CheckCircleIcon />
        <AlertDescription>
          {m.kit_csv_import_result_summary({
            imported: result.imported,
            skipped: result.skipped,
          })}
        </AlertDescription>
      </Alert>

      {ignoredColumns.length > 0 && (
        <Alert
          variant="warning"
          data-testid="csv-import-ignored-columns"
        >
          <WarningIcon />
          <AlertDescription>
            {m.kit_csv_import_result_ignored_columns({
              count: ignoredColumns.length,
              columns: ignoredColumns.join(', '),
            })}
          </AlertDescription>
        </Alert>
      )}

      {errors.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-sm font-medium text-warning-text">
            <WarningIcon className="size-4" />
            {m.kit_csv_import_result_skipped_rows()}
          </p>
          <ScrollArea className="max-h-64 rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">
                    {m.kit_csv_import_result_row()}
                  </TableHead>
                  <TableHead>{m.kit_csv_import_result_field()}</TableHead>
                  <TableHead>{m.kit_csv_import_result_value()}</TableHead>
                  <TableHead>{m.kit_csv_import_result_reason()}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {errors.map((error, index) => (
                  <TableRow key={`${error.line}-${error.field}-${index}`}>
                    <TableCell>{error.line}</TableCell>
                    <TableCell>
                      {error.field || m.kit_csv_import_result_whole_row()}
                    </TableCell>
                    <TableCell className="max-w-40 truncate">
                      {error.value || '-'}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {error.message}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
          {result.skipped > errors.length && (
            <p className="text-muted-foreground text-xs">
              {m.kit_csv_import_result_showing_first_reasons({
                count: errors.length,
              })}
            </p>
          )}
        </div>
      )}

      {hidden && (
        <p className="text-muted-foreground text-xs">
          {m.kit_csv_import_result_server_did_not_report_why()}
        </p>
      )}
    </div>
  )
}
