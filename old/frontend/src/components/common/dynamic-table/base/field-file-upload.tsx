import { useQuery } from '@tanstack/react-query'
import * as React from 'react'

import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { Picture } from '#/components/common/picture'
import {
  Field,
  FieldError,
  FieldLabel,
  FieldTitle,
} from '#/components/ui/field'
import { useStorageFiles } from '#/hooks/use-multipart-upload'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { settingQueryOptions } from '#/integrations/tanstack-query/queries/setting'
import { fileExtensionsToAccept } from '#/lib/file-input'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

type FieldFileUploadProps = {
  readonly label: string
  readonly accept?: string
  readonly maxFiles?: number
  readonly maxSize?: number
  readonly placeholder?: string
  readonly shouldDeleteFromStorage?: boolean
  readonly onStorageChange?: (
    storages: Array<WorkspaceFileShowResponse>,
  ) => void
  /** Already saved files: they show in the list so they can be removed. */
  readonly initialStorages?: Array<WorkspaceFileShowResponse>
}

export function FieldFileUpload({
  label,
  accept,
  maxFiles,
  maxSize,
  placeholder,
  shouldDeleteFromStorage,
  onStorageChange,
  initialStorages,
}: FieldFileUploadProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } =
    useFieldValidation<Array<File>>('FieldFileUpload')
  const [seedStorages] = React.useState<Array<WorkspaceFileShowResponse>>(
    () => initialStorages ?? [],
  )

  // Without this the saved file only showed in the read mode preview: in
  // edit mode the list came empty and there was no way to remove it.
  useStorageFiles(seedStorages, field.value.length > 0, field.onChange)

  const { data: settings } = useQuery(settingQueryOptions())

  const resolvedMaxSize =
    maxSize ?? settings?.FILE_UPLOAD_MAX_SIZE ?? 4 * 1024 * 1024
  const resolvedMaxFiles =
    maxFiles ?? settings?.FILE_UPLOAD_MAX_FILES_PER_UPLOAD ?? 1
  const resolvedAccept =
    accept ?? fileExtensionsToAccept(settings?.FILE_UPLOAD_ACCEPTED)

  return (
    <Field
      data-slot="field-file-upload"
      data-testid="field-file-upload"
      data-invalid={isInvalid}
    >
      <FieldLabel htmlFor={field.name}>{label}</FieldLabel>

      <FileUploadWithStorage
        id={field.name}
        data-testid="field-file-upload"
        value={field.value}
        onValueChange={field.onChange}
        onStorageChange={onStorageChange || ((): void => {})}
        initialStorages={seedStorages}
        accept={resolvedAccept}
        maxFiles={resolvedMaxFiles}
        maxSize={resolvedMaxSize}
        placeholder={placeholder}
        shouldDeleteFromStorage={shouldDeleteFromStorage}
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

type FieldFilePreviewProps = {
  readonly label: string
  readonly url?: string
  readonly alt?: string
}

/**
 * The saved file, read only: the `FieldFileUpload` counterpart in read
 * mode, where there is nothing to upload.
 */
export function FieldFilePreview({
  label,
  url,
  alt,
}: FieldFilePreviewProps): React.JSX.Element {
  return (
    <Field
      data-slot="field-file-preview"
      data-testid="field-file-upload"
    >
      <FieldTitle>{label}</FieldTitle>
      {url && (
        <div className="mt-2 p-2 border rounded-md">
          <Picture
            src={url}
            alt={alt || m.kit_field_file_upload_preview()}
            width={256}
            height={128}
            position="fold"
            className="w-full h-32 object-contain"
          />
        </div>
      )}
    </Field>
  )
}
