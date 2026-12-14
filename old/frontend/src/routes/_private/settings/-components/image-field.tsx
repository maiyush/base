import type * as React from 'react'

import { FileUploadWithStorage } from '#/components/common/multi-file-upload'
import { Field, FieldError, FieldTitle } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

const DEFAULT_MAX_SIZE = 4 * 1024 * 1024

type ImageFieldProps = {
  readonly label: string
  readonly placeholder: string
  readonly maxSize?: number
  /** Fixed name in the storage, so a new upload replaces the old file. */
  readonly staticName?: string
  /** The uploaded image, once the storage has it. */
  readonly onUploaded: (storage: WorkspaceFileShowResponse) => void
}

/**
 * One image, sent to the storage as soon as it is chosen. Lives inside an
 * `AppField` whose value is the chosen `File` list; the upload registers in
 * the `uploading-context`, which holds the form submit until it lands.
 */
export function ImageField({
  label,
  placeholder,
  maxSize = DEFAULT_MAX_SIZE,
  staticName,
  onUploaded,
}: ImageFieldProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } =
    useFieldValidation<Array<File>>('ImageField')

  return (
    <Field
      data-slot="image-field"
      data-invalid={isInvalid}
    >
      <FieldTitle>{label}</FieldTitle>
      <FileUploadWithStorage
        id={field.name}
        value={field.value}
        onValueChange={field.onChange}
        onStorageChange={(storages: Array<WorkspaceFileShowResponse>) => {
          const [storage] = storages
          if (storage?.url) onUploaded(storage)
        }}
        accept="image/*"
        maxFiles={1}
        maxSize={maxSize}
        placeholder={placeholder}
        shouldDeleteFromStorage={false}
        staticName={staticName}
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
