import React from 'react'

import { Skeleton } from '#/components/ui/skeleton'

/**
 * bpmn-js weighs ~1 MB and touches `document` on import: it comes in through `React.lazy`
 * only when the form screen mounts. Same pattern as Monaco.
 */
const BpmnCanvas = React.lazy(() => import('./-bpmn-canvas'))

type Props = React.ComponentProps<typeof BpmnCanvas>

export function BpmnEditor(props: Props): React.JSX.Element {
  return (
    <React.Suspense
      fallback={<Skeleton className="h-panel-lg min-h-96 w-full" />}
    >
      <BpmnCanvas {...props} />
    </React.Suspense>
  )
}
