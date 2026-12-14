import DmnModeler from 'dmn-js/lib/Modeler'
import React from 'react'
import { toast } from 'sonner'

import 'dmn-js/dist/assets/diagram-js.css'
import 'dmn-js/dist/assets/dmn-js-shared.css'
import 'dmn-js/dist/assets/dmn-js-drd.css'
import 'dmn-js/dist/assets/dmn-js-decision-table.css'
import 'dmn-js/dist/assets/dmn-js-decision-table-controls.css'
import 'dmn-js/dist/assets/dmn-js-literal-expression.css'
import 'dmn-js/dist/assets/dmn-font/css/dmn-embedded.css'

import { m } from '#/paraglide/messages.js'

type Props = {
  value: string
  /** The latest XML, read on the dialog Save. */
  saveRef: React.RefObject<(() => Promise<string | null>) | null>
}

/**
 * The dmn-js editor (DRD + decision table). Same design as the BPMN canvas:
 * instance in `useEffect`, `destroy()` on unmount. It does not emit on every
 * keystroke (the decision table fires many events); whoever wants the XML asks
 * through `saveRef` at save time.
 */
export default function DmnCanvas({
  value,
  saveRef,
}: Props): React.JSX.Element {
  const container = React.useRef<HTMLDivElement>(null)
  const initial = React.useRef(value)

  React.useEffect(() => {
    if (!container.current) return undefined
    const modeler = new DmnModeler({ container: container.current })

    async function load(): Promise<void> {
      try {
        await modeler.importXML(initial.current)
        // The XML carries `DMNDI`, and dmn-js opens the first view, which is the DRD. The
        // dialog is "Tabela de decisao": it opens straight on it when it exists.
        const table = modeler
          .getViews()
          .find((view) => view.type === 'decisionTable')
        if (table) await modeler.open(table)
      } catch {
        toast.error(m.bpm_modeler_load_error())
      }
    }
    void load()

    saveRef.current = async (): Promise<string | null> => {
      try {
        const { xml } = await modeler.saveXML({ format: true })
        return xml ?? null
      } catch {
        toast.error(m.bpm_modeler_save_error())
        return null
      }
    }

    return (): void => {
      saveRef.current = null
      modeler.destroy()
    }
  }, [saveRef])

  return (
    <div
      ref={container}
      data-testid="dmn-canvas"
      className="h-panel min-h-80 w-full rounded-md border bg-background"
    />
  )
}
