import { FormEditor } from '@bpmn-io/form-js'
import React from 'react'
import { toast } from 'sonner'

import '@bpmn-io/form-js/dist/assets/form-js.css'
import '@bpmn-io/form-js/dist/assets/form-js-editor.css'

import { isRecord } from '#/lib/payload-guard'
import { m } from '#/paraglide/messages.js'
import type { JsonObject } from '@lowcodejs/shared'

const EMPTY_SCHEMA: JsonObject = {
  type: 'default',
  id: 'Form_1',
  schemaVersion: 16,
  components: [],
}

type Props = {
  value: JsonObject | null
  /** The latest schema, read on the dialog Save. */
  saveRef: React.RefObject<(() => JsonObject | null) | null>
}

/**
 * The bpmn.io form builder. The schema components become the fields of the
 * userTask new table (textfield → short text, select → dropdown...).
 */
export default function FormCanvas({
  value,
  saveRef,
}: Props): React.JSX.Element {
  const container = React.useRef<HTMLDivElement>(null)
  const initial = React.useRef(value)

  React.useEffect(() => {
    if (!container.current) return undefined
    const editor = new FormEditor({ container: container.current })

    async function load(): Promise<void> {
      try {
        await editor.importSchema(initial.current ?? EMPTY_SCHEMA)
      } catch {
        toast.error(m.bpm_modeler_load_error())
      }
    }
    void load()

    saveRef.current = (): JsonObject | null => {
      try {
        const schema: unknown = editor.saveSchema()
        if (isRecord(schema)) return { ...schema }
        return null
      } catch {
        toast.error(m.bpm_modeler_save_error())
        return null
      }
    }

    return (): void => {
      saveRef.current = null
      editor.destroy()
    }
  }, [saveRef])

  return (
    <div
      ref={container}
      data-testid="form-canvas"
      className="h-panel min-h-80 w-full rounded-md border bg-background"
    />
  )
}
