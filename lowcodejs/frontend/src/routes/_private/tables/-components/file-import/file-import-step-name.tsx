import { FileTextIcon, WarningIcon } from '@phosphor-icons/react'
import type React from 'react'
import { useWatch } from 'react-hook-form'
import type { UseFormReturn } from 'react-hook-form'

import { FieldText } from '#/components/common/dynamic-table'
import { truncateText } from '#/components/common/truncated-text'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Field, FieldDescription, FieldLabel } from '#/components/ui/field'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '#/components/ui/item'
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import type { SelectItemData } from '#/components/ui/select'
import { AppField } from '#/integrations/react-hook-form/app-field'
import { FILE_IMPORT_HEADER_CANDIDATES } from '#/lib/constant'
import { FILE_IMPORT_DELIMITER_LABEL } from '#/lib/labels'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableImportUploadResponse } from '@lowcodejs/shared'

import { useFileImport } from './file-import-context'
import { FileImportPreview } from './file-import-preview'
import type { TableFileImportFormValues } from './file-import-values'

type FileImportStepNameProps = {
  readonly form: UseFormReturn<TableFileImportFormValues>
  /** Reprocesses the file with the current sheet and header row. */
  readonly onReanalyze: () => void
}

/**
 * Step 2: the table name and where the data comes from.
 *
 * Sheet and header row stay here, not on step 3, because both change the
 * **set of columns** — deciding them after configuring the types would throw the
 * configuration away.
 */
export function FileImportStepName({
  form,
  onReanalyze,
}: FileImportStepNameProps): React.JSX.Element {
  const { upload, analysis } = useFileImport('FileImportStepName')
  // `useWatch` and not `form.watch`: `watch` subscribes the `useForm` root (the
  // whole wizard) and re-renders it on every change; here only this step listens.
  const sheetId = useWatch({ control: form.control, name: 'sheetId' })
  const headerRowIndex = useWatch({
    control: form.control,
    name: 'headerRowIndex',
  })

  const sheetItems: Array<SelectItemData> = (upload?.sheets ?? []).map(
    (sheet) => ({ value: sheet.id, label: sheet.name }),
  )

  // The rows of the analyzed sheet: the upload ones are from the first sheet, and switching the
  // sheet kept the selector with the previous header (FE-117).
  const rawRows = analysis?.rawRows ?? upload?.rawRows ?? []
  const headerItems: Array<SelectItemData> = rawRows
    .slice(0, FILE_IMPORT_HEADER_CANDIDATES)
    .map((row, index) => ({
      value: String(index),
      label: m.import_header_row_option({
        line: index + 1,
        summary: summarize(row),
      }),
    }))

  const previewColumns = (analysis?.columns ?? []).map((column) => ({
    name: column.name,
    included: true,
  }))

  return (
    <div
      data-testid="file-import-step-name"
      className="flex min-h-0 flex-col gap-4 p-4 lg:flex-row"
    >
      <div className="flex w-full shrink-0 flex-col gap-4 lg:w-1/4">
        <AppField
          name="listName"
          control={form.control}
        >
          <FieldText
            label={m.tables_file_import_step_name_table_name()}
            placeholder={m.tables_file_import_step_name_e_g_customers()}
            icon={<FileTextIcon />}
            required
          />
        </AppField>

        {sheetItems.length > 1 && (
          <Field data-testid="file-import-sheet-field">
            <FieldLabel htmlFor="file-import-sheet">
              {m.tables_file_import_step_name_spreadsheet_sheet()}
            </FieldLabel>
            <Select
              items={sheetItems}
              value={sheetId ?? ''}
              onValueChange={(value) => {
                form.setValue('sheetId', value)
                onReanalyze()
              }}
            >
              <SelectTrigger id="file-import-sheet">
                <SelectValue
                  placeholder={m.tables_file_import_step_name_select_sheet()}
                />
              </SelectTrigger>
              <SelectContent />
            </Select>
          </Field>
        )}

        {headerItems.length > 0 && (
          <Field data-testid="file-import-header-field">
            <FieldLabel htmlFor="file-import-header">
              {m.tables_file_import_step_name_header_row()}
            </FieldLabel>
            <Select
              items={headerItems}
              value={String(headerRowIndex)}
              onValueChange={(value) => {
                form.setValue('headerRowIndex', Number(value))
                onReanalyze()
              }}
            >
              <SelectTrigger id="file-import-header">
                <SelectValue
                  placeholder={m.tables_file_import_step_name_select_row()}
                />
              </SelectTrigger>
              <SelectContent />
            </Select>
            <FieldDescription>
              {m.tables_file_import_step_name_everything_above_chosen_row_discarded()}
            </FieldDescription>
          </Field>
        )}

        {upload && (
          <Item variant="outline">
            <ItemContent className="min-w-0">
              <ItemTitle className="w-full truncate">
                {upload.file.name}
              </ItemTitle>
              <ItemDescription className="text-xs">
                {m.tables_file_import_step_name_summary({
                  columns: analysis?.columnCount ?? 0,
                  rows: analysis?.dataRowCount ?? 0,
                  encoding: upload.encoding,
                })}
                {upload.delimiter &&
                  m.tables_file_import_step_name_separator({
                    separator: FILE_IMPORT_DELIMITER_LABEL[upload.delimiter](),
                  })}
              </ItemDescription>
            </ItemContent>
          </Item>
        )}

        {upload && <FileImportTruncatedNotice upload={upload} />}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="text-sm font-medium">{m.common_preview()}</h3>
        <FileImportPreview
          columns={previewColumns}
          rows={analysis?.previewRows ?? []}
        />
      </div>
    </div>
  )
}

/**
 * The backend stops reading at the rows cap (F4b-08) and marks `truncated`: without the
 * warning, the table was born with fewer rows than the file and nobody knew.
 */
export function FileImportTruncatedNotice({
  upload,
}: {
  readonly upload: Pick<
    WorkspaceTableImportUploadResponse,
    'truncated' | 'totalRows'
  >
}): React.JSX.Element | null {
  if (!upload.truncated) return null

  return (
    <Alert
      variant="warning"
      data-testid="file-import-truncated"
    >
      <WarningIcon />
      <AlertDescription>
        {m.tables_file_import_step_name_truncated({ rows: upload.totalRows })}
      </AlertDescription>
    </Alert>
  )
}

/** The row first cells, so the selector shows what it contains. */
function summarize(row: ReadonlyArray<string>): string {
  const text = row
    .slice(0, 4)
    .map((cell) => cell.trim())
    .filter(Boolean)
    .join(' · ')

  if (!text) return m.import_header_row_empty()
  return truncateText(text, 60)
}
