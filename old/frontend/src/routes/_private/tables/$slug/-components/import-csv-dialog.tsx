import { DownloadIcon, WarningCircleIcon } from '@phosphor-icons/react'
import React from 'react'

import { CsvImportResult } from '#/components/common/csv-import-result'
import { Alert, AlertDescription } from '#/components/ui/alert'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Field, FieldDescription, FieldLabel } from '#/components/ui/field'
import { Input } from '#/components/ui/input'
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
  ProgressValue,
} from '#/components/ui/progress'
import { Spinner } from '#/components/ui/spinner'
import { useCsvRowsImport } from '#/hooks/use-csv-import-socket'
import type { MenuOpenedDialog } from '#/hooks/use-menu-return-focus'
import type { DialogHandle } from '#/lib/dialog-handle'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

type ImportCsvDialogProps = Merge<
  { readonly opener: MenuOpenedDialog<DialogHandle> },
  { readonly slug: string }
>

export function ImportCsvDialog({
  opener,
  slug,
}: ImportCsvDialogProps): React.JSX.Element {
  return (
    <Dialog handle={opener.handle}>
      <DialogContent finalFocus={opener.finalFocus}>
        <ImportCsvContent slug={slug} />
      </DialogContent>
    </Dialog>
  )
}

function ImportCsvContent({
  slug,
}: {
  readonly slug: string
}): React.JSX.Element {
  const {
    phase,
    file,
    errorMsg,
    result,
    progress,
    percent,
    selectFile,
    submit,
    downloadTemplate,
  } = useCsvRowsImport(slug)

  const isIdle = phase === 'idle'
  const isUploading = phase === 'uploading'
  const isProcessing = phase === 'processing'
  const isDone = phase === 'done'
  const isError = phase === 'error'

  const showFileInput = isIdle || isError
  const showSubmitButton = isIdle || isError

  return (
    <React.Fragment>
      <DialogHeader>
        <DialogTitle>{m.rows_import_csv_dialog_import_csv()}</DialogTitle>
        <DialogDescription>
          {m.rows_import_csv_dialog_download_template_fill_data_upload()}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void downloadTemplate()}
        >
          <DownloadIcon data-icon="inline-start" />
          {m.rows_import_csv_dialog_download_template()}
        </Button>

        {showFileInput && (
          <Field>
            <FieldLabel htmlFor="csv-file-input">
              {m.rows_import_csv_dialog_csv_file()}
            </FieldLabel>
            <Input
              id="csv-file-input"
              type="file"
              accept=".csv"
              onChange={(e) => selectFile(e.target.files?.[0] ?? null)}
            />
            {file && <FieldDescription>{file.name}</FieldDescription>}
          </Field>
        )}

        {isProcessing && (
          <Progress value={percent}>
            <div className="flex justify-between text-sm">
              <span>
                {m.rows_import_csv_dialog_rows({
                  value: progress?.processed ?? 0,
                  value2: progress?.total ?? 0,
                })}
              </span>
              <ProgressValue />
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
      </div>

      <DialogFooter>
        {showSubmitButton && (
          <Button
            onClick={(): void => void submit()}
            disabled={!file || isUploading}
          >
            {m.common_import()}
          </Button>
        )}

        {isUploading && (
          <Button disabled>
            <Spinner data-icon="inline-start" />
            {m.rows_import_csv_dialog_sending()}
          </Button>
        )}

        {isProcessing && (
          <Button disabled>
            <Spinner data-icon="inline-start" />
            {m.rows_import_csv_dialog_importing()}
          </Button>
        )}

        {isDone && (
          <DialogClose render={<Button />}>{m.common_close()}</DialogClose>
        )}
      </DialogFooter>
    </React.Fragment>
  )
}
