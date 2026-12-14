import { Suspense, useId } from 'react'

import type { EditorMode } from '#/components/common/rich-editor'
import {
  Editor,
  EditorBody,
  EditorBubble,
  EditorCharCount,
  EditorModeTabs,
  EditorSkeleton,
  EditorToolbar,
} from '#/components/common/rich-editor/lazy'
import { Field, FieldError, FieldLabel } from '#/components/ui/field'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'

type FieldEditorProps = {
  readonly label: string
  readonly defaultMode?: EditorMode
}

export function FieldEditor({
  label,
  defaultMode,
}: FieldEditorProps): React.JSX.Element {
  const { field, isInvalid, errors, errorId } =
    useFieldValidation<string>('FieldEditor')
  const labelId = useId()

  return (
    <Field
      data-slot="field-editor"
      data-testid="field-editor"
      data-invalid={isInvalid}
    >
      <FieldLabel id={labelId}>{label}</FieldLabel>
      <div
        role="group"
        aria-labelledby={labelId}
        className="border rounded-md overflow-hidden group-data-[invalid=true]/field:border-destructive"
      >
        <Suspense fallback={<EditorSkeleton />}>
          <Editor
            value={field.value || ''}
            onChange={(value) => field.onChange(value)}
            defaultMode={defaultMode}
          >
            <EditorModeTabs />
            <EditorToolbar />
            <EditorBody />
            <EditorBubble />
            <EditorCharCount />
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
