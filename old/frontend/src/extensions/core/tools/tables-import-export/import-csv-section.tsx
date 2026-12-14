import {
  DownloadIcon,
  UploadIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import React from 'react'

import { CsvImportResult } from '#/components/common/csv-import-result'
import { TableCombobox } from '#/components/common/dynamic-table'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import { Spinner } from '#/components/ui/spinner'
import { useCsvRowsImport } from '#/hooks/use-csv-import-socket'
import { m } from '#/paraglide/messages.js'

export function ImportCsvSection(): React.JSX.Element {
  const [tableId, setTableId] = React.useState<string>('')
  const [tableSlug, setTableSlug] = React.useState<string | null>(null)
  const {
    phase,
    file,
    errorMsg,
    result,
    progress,
    percent,
    selectFile,
    submit,
    reset,
    downloadTemplate,
  } = useCsvRowsImport(tableSlug)

  function handleTableChange(id: string, slug?: string): void {
    setTableId(id)
    setTableSlug(slug ?? null)
    reset()
  }

  function resetAll(): void {
    setTableId('')
    setTableSlug(null)
    reset()
  }

  const isIdle = phase === 'idle'
  const isUploading = phase === 'uploading'
  const isProcessing = phase === 'processing'
  const isDone = phase === 'done'
  const isError = phase === 'error'

  const isBusy = isUploading || isProcessing
  const showFileInput = (isIdle || isError) && Boolean(tableSlug)
  const showSubmitButton = isIdle || isError

  return (
    <Card data-testid="import-csv-section">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UploadIcon className="size-5" />
          {m.import_export_import_csv_section_import_rows_via_csv()}
        </CardTitle>
        <CardDescription>
          {m.import_export_import_csv_section_select_table_download()}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <FieldGroup className="gap-4">
          <Field>
            <FieldLabel htmlFor="import-csv-table">
              {m.import_export_import_csv_section_table()}
            </FieldLabel>
            <TableCombobox
              perPage={10}
              data-testid="table-combobox-paginated"
              id="import-csv-table"
              value={tableId}
              onValueChange={handleTableChange}
              placeholder={m.import_export_import_csv_section_select_table()}
              disabled={isBusy}
            />
          </Field>

          {tableSlug && (
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              onClick={(): void => void downloadTemplate()}
              disabled={isBusy}
            >
              <DownloadIcon data-icon="inline-start" />
              {m.import_export_import_csv_section_download_csv_template()}
            </Button>
          )}

          {showFileInput && (
            <Field>
              <FieldLabel htmlFor="import-csv-file-input">
                {m.import_export_import_csv_section_csv_file()}
              </FieldLabel>
              <Input
                id="import-csv-file-input"
                type="file"
                accept=".csv"
                onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
                disabled={isBusy}
              />
              {file && <FieldDescription>{file.name}</FieldDescription>}
            </Field>
          )}
        </FieldGroup>

        {isProcessing && (
          <Progress value={percent}>
            <div className="flex justify-between text-sm">
              <span>
                {m.import_export_import_csv_section_rows({
                  value: progress?.processed ?? 0,
                  value2: progress?.total ?? 0,
                })}
              </span>
              <ProgressValue className="text-foreground" />
            </div>
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
        )}

        {isDone && result && <CsvImportResult result={result} />}

        {isError && errorMsg && (
          <Alert variant="destructive">
            <WarningCircleIcon />
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}
      </CardContent>

      <CardFooter className="justify-end gap-2">
        {isDone && (
          <Button
            variant="outline"
            onClick={resetAll}
          >
            {m.import_export_import_csv_section_new_import()}
          </Button>
        )}

        {showSubmitButton && (
          <Button
            type="button"
            data-testid="import-csv-submit-btn"
            disabled={!file || !tableSlug || isUploading}
            onClick={(): void => void submit()}
          >
            <UploadIcon data-icon="inline-start" />
            {m.common_import()}
          </Button>
        )}

        {isBusy && (
          <Button disabled>
            <Spinner data-icon="inline-start" />
            {m.import_export_import_csv_section_importing()}
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}
