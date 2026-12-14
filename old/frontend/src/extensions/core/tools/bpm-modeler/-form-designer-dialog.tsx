import React from 'react'

import type { DialogTrigger } from '#/components/ui/dialog'
import { m } from '#/paraglide/messages.js'
import type { JsonObject, Merge } from '@lowcodejs/shared'

import { ModelerDialog } from './-modeler-dialog'

const FormCanvas = React.lazy(() => import('./-form-canvas'))

type Props = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    elementName: string
    formSchema: JsonObject | null
    onSave: (schema: JsonObject) => void
  }
>

/** The userTask form in form-js; the schema seeds the table fields. */
export function FormDesignerDialog({
  elementName,
  formSchema,
  ...rest
}: Props): React.JSX.Element {
  const saveRef = React.useRef<(() => JsonObject | null) | null>(null)

  return (
    <ModelerDialog
      {...rest}
      title={m.bpm_form_designer_dialog_form({ elementName })}
      description={m.bpm_form_designer_dialog_fields_drawn_here_become_fields()}
      saveLabel={m.bpm_form_designer_dialog_use_form()}
      read={() => saveRef.current?.() ?? null}
    >
      <FormCanvas
        value={formSchema}
        saveRef={saveRef}
      />
    </ModelerDialog>
  )
}
