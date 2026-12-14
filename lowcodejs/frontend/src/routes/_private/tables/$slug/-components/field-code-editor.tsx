import { Suspense, lazy } from 'react'

import { FieldError } from '#/components/ui/field'
import { Skeleton } from '#/components/ui/skeleton'
import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import { useFieldValidation } from '#/integrations/react-hook-form/use-field-validation'
import { m } from '#/paraglide/messages.js'
import type { WorkspaceTableShowResponse } from '@lowcodejs/shared'

import type { HookType } from './code-editor'

// Lazy load of the Monaco Editor (76MB dependency). Goes straight to the file,
// not to the piece `index.ts`: the Monaco chunk must stay out of the index.
const CodeEditor = lazy(async () => {
  const mod = await import('./code-editor/code-editor')
  return { default: mod.CodeEditor }
})

function CodeEditorSkeleton(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-5 w-32" />
      <div className="border rounded-md p-4 flex flex-col gap-2">
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    </div>
  )
}

type FieldCodeEditorProps = {
  readonly label?: string
  readonly table?: WorkspaceTableShowResponse
  readonly hook?: HookType
}

export function FieldCodeEditor({
  label,
  table,
  hook,
}: FieldCodeEditorProps): React.JSX.Element {
  const { field } = useFieldValidation<string>('FieldCodeEditor')
  const isValid = FormSchema.isValidIIFE(field.value)

  return (
    <div
      data-slot="field-code-editor"
      data-testid="field-code-editor"
    >
      <Suspense fallback={<CodeEditorSkeleton />}>
        <CodeEditor
          value={field.value}
          onChange={(value) => field.onChange(value)}
          label={label}
          table={table}
          hook={hook}
        />
      </Suspense>
      {!isValid && field.value.trim() && (
        <FieldError className="mt-1">
          {m.fields_field_code_editor_iife_format()} (async () =&gt; {'{ ... }'}
          )();
        </FieldError>
      )}
    </div>
  )
}
