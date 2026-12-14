import React from 'react'

import type { DialogTrigger } from '#/components/ui/dialog'
import { m } from '#/paraglide/messages.js'
import type { Merge } from '@lowcodejs/shared'

import { emptyDmn } from './-empty-diagram'
import { ModelerDialog } from './-modeler-dialog'

const DmnCanvas = React.lazy(() => import('./-dmn-canvas'))

type Props = Merge<
  React.ComponentProps<typeof DialogTrigger>,
  {
    elementName: string
    /** `dmnXml` and not `value`: `value` collides with the trigger DOM attribute. */
    dmnXml: string | null
    onSave: (xml: string) => void
  }
>

/** The DMN decision of a business rule. */
export function DmnDialog({
  elementName,
  dmnXml,
  ...rest
}: Props): React.JSX.Element {
  const saveRef = React.useRef<(() => Promise<string | null>) | null>(null)

  return (
    <ModelerDialog
      {...rest}
      title={m.bpm_dmn_dialog_decision({ elementName })}
      description={
        <React.Fragment>
          {m.bpm_dmn_dialog_dmn_decision_table_simple_rules()}{' '}
          <code>beforeSave</code>{' '}
          {m.bpm_dmn_dialog_source_table_when_mapping_saved()}
        </React.Fragment>
      }
      saveLabel={m.bpm_dmn_dialog_use_decision()}
      read={() => saveRef.current?.() ?? null}
    >
      <DmnCanvas
        value={dmnXml ?? emptyDmn(elementName)}
        saveRef={saveRef}
      />
    </ModelerDialog>
  )
}
