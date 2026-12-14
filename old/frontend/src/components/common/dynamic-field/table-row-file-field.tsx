import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { Field, FieldError } from '#/components/ui/field'
import { Spinner } from '#/components/ui/spinner'
import { useStorageFiles } from '#/hooks/use-multipart-upload'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { cn } from '#/lib/cn'
import { fileExtensionsToAccept } from '#/lib/file-input'
import { isFileFieldValue } from '#/lib/row-form-value'
import type { FileFieldValue } from '#/lib/table'
import { resolveFieldLabel } from '#/lib/table'
import { m } from '#/paraglide/messages.js'
import type {
  WorkspaceFieldShowResponse as FieldRecord,
  WorkspaceFileShowResponse,
} from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowFileFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowFileField({
  field,
  disabled,
}: TableRowFileFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<FileFieldValue>('TableRowFileField')
  const rawValue = formField.value
  let value: FileFieldValue = { files: [], storages: [] }
  if (isFileFieldValue(rawValue)) value = rawValue

  // The latest value, not the render one. Removing a file fires
  // `onStorageChange` and `onValueChange` in the same round, and both
  // spread the render `value`: the second returned what the first
  // had removed, and the removed file came back on save.
  const latestRef = React.useRef(value)
  // The latest value, written after the render commits: the React Compiler
  // rejects a ref written during render (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  React.useLayoutEffect(() => {
    latestRef.current = value
  })
  const patchValue = (patch: Partial<FileFieldValue>): void => {
    const next = { ...latestRef.current, ...patch }
    latestRef.current = next
    formField.onChange(next)
  }

  const { data: settings } = useQuery(settingQueryOptions())

  const resolvedAccept = fileExtensionsToAccept(settings?.FILE_UPLOAD_ACCEPTED)

  const [initialStorages] = React.useState<Array<WorkspaceFileShowResponse>>(
    () => value.storages,
  )
  const isLoadingFiles = useStorageFiles(
    initialStorages,
    value.files.length > 0,
    (files) => formField.onChange({ files, storages: initialStorages }),
  )

  if (isLoadingFiles) {
    return (
      <Field data-slot="table-row-file-field">
        <TableRowFieldLabel field={field} />
        <div
          role="status"
          className="flex items-center gap-2 p-4 border rounded-md"
        >
          <Spinner aria-hidden />
          <span className="text-sm text-muted-foreground">
            {m.rows_table_row_file_field_loading_files()}
          </span>
        </div>
      </Field>
    )
  }

  let maxFiles = 1
  if (field.multiple) {
    maxFiles = settings?.FILE_UPLOAD_MAX_FILES_PER_UPLOAD ?? 10
  }

  return (
    <Field
      data-slot="table-row-file-field"
      data-testid="table-row-file-upload"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        field={field}
        htmlFor={formField.name}
      />
      <FileUploadWithStorage
        id={formField.name}
        data-testid="table-row-file-upload"
        label={resolveFieldLabel(field, 'form')}
        value={value.files}
        onValueChange={(files) => patchValue({ files })}
        onStorageChange={(storages) => patchValue({ storages })}
        initialStorages={initialStorages}
        maxFiles={maxFiles}
        accept={resolvedAccept}
        className={cn(disabled && 'pointer-events-none opacity-50')}
      />
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
