import {
  FileArrowUpIcon,
  FileCsvIcon,
  FileXlsIcon,
  UploadIcon,
} from '@phosphor-icons/react'
import type React from 'react'
import { toast } from 'sonner'

import {
  FileUpload,
  FileUploadDropzone,
  FileUploadTrigger,
} from '#/components/common/multi-file-upload'
import { Button } from '#/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '#/components/ui/item'
import { formatFileSize } from '#/lib/br-number'
import { FILE_IMPORT_ACCEPT, FILE_IMPORT_MAX_SIZE } from '#/lib/constant'
import { m } from '#/paraglide/messages.js'

import { useFileImport } from './file-import-context'

const MAX_SIZE_LABEL = formatFileSize(FILE_IMPORT_MAX_SIZE)

/**
 * Step 1: pick the file.
 *
 * `FileUpload` **without** `onUpload` is a pure picker — no network happens here. The
 * upload is the footer "Continuar" button, because only it knows how to chain
 * upload → analysis before turning the page. `FileUploadWithStorage` does not fit:
 * it always does the presigned URL flow, and this file does not become any record
 * attachment.
 */
export function FileImportStepUpload(): React.JSX.Element {
  const { file, setFile } = useFileImport('FileImportStepUpload')

  let selectedFiles: Array<File> = []
  if (file) selectedFiles = [file]

  return (
    <div
      data-testid="file-import-step-upload"
      className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">
          {m.tables_file_import_step_upload_upload_spreadsheet()}
        </h2>
        <p className="text-sm text-muted-foreground">
          {m.tables_file_import_step_upload_we_accept_csv_xlsx_up({
            MAX_SIZE_LABEL,
          })}
        </p>
      </div>

      <FileUpload
        data-testid="file-import-dropzone-root"
        accept={FILE_IMPORT_ACCEPT}
        maxFiles={1}
        maxSize={FILE_IMPORT_MAX_SIZE}
        value={selectedFiles}
        onValueChange={(files) => setFile(files[0] ?? null)}
        onFileReject={(_rejected, message) => {
          toast.error(m.tables_file_import_step_upload_file_rejected(), {
            description: message,
          })
        }}
      >
        <FileUploadDropzone
          data-testid="file-import-dropzone"
          className="flex-col gap-2 border-dotted py-10 text-center"
        >
          <FileArrowUpIcon className="size-8 text-muted-foreground" />
          <span className="text-sm">
            {m.tables_file_import_step_upload_drag_file_here()}
          </span>
          <FileUploadTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                data-testid="file-import-choose-file-btn"
              />
            }
          >
            <UploadIcon data-icon="inline-start" />
            {m.tables_file_import_step_upload_choose_file()}
          </FileUploadTrigger>
          <span className="text-xs text-muted-foreground">
            {m.tables_file_import_step_upload_csv_xlsx_up({ MAX_SIZE_LABEL })}
          </span>
        </FileUploadDropzone>
      </FileUpload>

      {file && (
        <Item
          variant="outline"
          data-testid="file-import-selected-file"
        >
          <ItemMedia>
            <FileIcon name={file.name} />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="w-full truncate">{file.name}</ItemTitle>
            <ItemDescription className="text-xs">
              {formatFileSize(file.size)}
            </ItemDescription>
          </ItemContent>
          <ItemActions>
            <Button
              variant="ghost"
              size="sm"
              data-testid="file-import-clear-file-btn"
              onClick={() => setFile(null)}
            >
              {m.tables_file_import_step_upload_change()}
            </Button>
          </ItemActions>
        </Item>
      )}

      <p className="text-xs text-muted-foreground">
        {m.tables_file_import_step_upload_old()} <code>.xls</code>{' '}
        {m.tables_file_import_step_upload_format_not_accepted_open_spreadsheet()}{' '}
        <code>.xlsx</code>.
      </p>
    </div>
  )
}

function FileIcon({ name }: { readonly name: string }): React.JSX.Element {
  if (name.toLowerCase().endsWith('.csv')) {
    return <FileCsvIcon className="size-6 shrink-0 text-muted-foreground" />
  }
  return <FileXlsIcon className="size-6 shrink-0 text-muted-foreground" />
}
