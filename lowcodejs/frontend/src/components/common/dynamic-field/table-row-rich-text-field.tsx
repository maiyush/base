import { Suspense } from 'react'

import {
  Editor,
  EditorBody,
  EditorBubble,
  EditorModeTabs,
  EditorSkeleton,
  EditorToolbar,
  RichText,
} from '#/components/common/rich-editor/lazy'
import { Field, FieldError } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import type { WorkspaceFieldShowResponse as FieldRecord } from '@lowcodejs/shared'

import { TableRowFieldLabel } from './table-row-field-label'

type TableRowRichTextFieldProps = {
  readonly field: FieldRecord
  readonly disabled?: boolean
}

export function TableRowRichTextField({
  field,
  disabled,
}: TableRowRichTextFieldProps): React.JSX.Element {
  const {
    field: formField,
    isInvalid,
    errors,
    errorId,
  } = useFieldValidation<string>('TableRowRichTextField')
  const labelId = `${formField.name}-label`

  if (disabled) {
    return (
      <Field
        data-slot="table-row-rich-text-field"
        data-testid="table-row-rich-text"
      >
        <TableRowFieldLabel field={field} />
        <div className="border rounded-md p-4 bg-muted min-h-25">
          <Suspense fallback={<Skeleton className="h-20 w-full" />}>
            <RichText content={formField.value || ''} />
          </Suspense>
        </div>
      </Field>
    )
  }

  return (
    <Field
      data-slot="table-row-rich-text-field"
      data-testid="table-row-rich-text"
      data-invalid={isInvalid}
    >
      <TableRowFieldLabel
        id={labelId}
        field={field}
      />
      <div className="border rounded-md overflow-hidden group-data-[invalid=true]/field:border-destructive">
        <Suspense fallback={<EditorSkeleton />}>
          <Editor
            value={formField.value || ''}
            onChange={(value) => formField.onChange(value)}
            defaultMode="rich"
            ariaLabelledBy={labelId}
          >
            <EditorModeTabs />
            <EditorToolbar />
            <EditorBody />
            <EditorBubble />
          </Editor>
        </Suspense>
      </div>
      {isInvalid && (
        <FieldError
          id={errorId}
          errors={errors}
        />
      )}
    </Field>
  )
}
