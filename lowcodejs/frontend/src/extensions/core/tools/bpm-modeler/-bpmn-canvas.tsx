import BpmnModeler from 'bpmn-js/lib/Modeler'
import type Canvas from 'diagram-js/lib/core/Canvas'
import React from 'react'
import { toast } from 'sonner'

import 'bpmn-js/dist/assets/diagram-js.css'
import 'bpmn-js/dist/assets/bpmn-js.css'
import 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css'

import { m } from '#/paraglide/messages.js'

import { EMPTY_DIAGRAM } from './-empty-diagram'

const PALETTE_WIDTH = 90

type Props = {
  /** The input XML; empty opens the initial diagram. */
  value: string
  /** Each edit returns the serialized XML (`saveXML({ format: true })`). */
  onChange: (xml: string) => void
}

/**
 * The bpmn-js editor, in the shape of the official `modeler` example: an instance created
 * in a `useEffect` over a `ref`, `importXML` on load, `commandStack.changed`
 * for each edit, `destroy()` on unmount. The bpmn.io watermark stays
 * visible; the license requires it.
 *
 * It only mounts on the client: the importer does `React.lazy` (the package touches
 * `document` on import).
 */
export default function BpmnCanvas({
  value,
  onChange,
}: Props): React.JSX.Element {
  const container = React.useRef<HTMLDivElement>(null)
  // The latest `onChange`, without entering the effect deps: recreating the
  // modeler on every parent render would lose the diagram.
  const emitChange = React.useEffectEvent((xml: string): void => onChange(xml))

  // The initial XML comes in once: the editor is the source of truth while
  // mounted, and reimporting on every `onChange` would lose selection and zoom.
  const initial = React.useRef(value)

  React.useEffect(() => {
    if (!container.current) return undefined

    const modeler = new BpmnModeler({ container: container.current })
    let disposed = false

    async function load(): Promise<void> {
      try {
        await modeler.importXML(initial.current || EMPTY_DIAGRAM)
        if (disposed) return
        const canvas = modeler.get<Canvas>('canvas')
        canvas.zoom('fit-viewport')
        // The palette is a ~90px overlay on the left: without this offset the
        // first element stays hidden behind it.
        canvas.scroll({ dx: PALETTE_WIDTH, dy: 0 })
      } catch {
        // Unmounting in the middle of the import (`destroy()` above) brings the canvas down and the
        // import blows up in `getLayer`: it is not a diagram error.
        if (disposed) return
        toast.error(m.bpm_modeler_load_error())
      }
    }

    modeler.on('commandStack.changed', async (): Promise<void> => {
      try {
        const { xml } = await modeler.saveXML({ format: true })
        if (xml && !disposed) emitChange(xml)
      } catch {
        toast.error(m.bpm_modeler_save_error())
      }
    })

    void load()

    return (): void => {
      disposed = true
      modeler.destroy()
    }
  }, [])

  return (
    <div
      ref={container}
      data-testid="bpmn-canvas"
      className="h-panel-lg min-h-96 w-full rounded-md border bg-background"
    />
  )
}
