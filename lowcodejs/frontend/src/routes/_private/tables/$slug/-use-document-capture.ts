import React from 'react'

type DocumentCaptureHandlers = {
  readonly onPointerDown: (event: PointerEvent) => void
  readonly onKeyDown: (event: KeyboardEvent) => void
}

/**
 * Listens to `pointerdown` and `keydown` on the document, in the capture phase,
 * while `enabled` is true.
 *
 * The handlers go through `useEffectEvent`: they always read the current render
 * (the row, the forms, the submit handlers) without being dependencies, so the
 * listeners are attached once when `enabled` turns on and removed once when it
 * turns off, instead of being swapped on every render.
 */
export function useDocumentCapture(
  enabled: boolean,
  handlers: DocumentCaptureHandlers,
): void {
  const handlePointerDown = React.useEffectEvent((event: PointerEvent) => {
    handlers.onPointerDown(event)
  })
  const handleKeyDown = React.useEffectEvent((event: KeyboardEvent) => {
    handlers.onKeyDown(event)
  })

  React.useEffect((): (() => void) | undefined => {
    if (!enabled) return undefined

    function onPointerDown(event: PointerEvent): void {
      handlePointerDown(event)
    }
    function onKeyDown(event: KeyboardEvent): void {
      handleKeyDown(event)
    }

    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return (): void => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [enabled])
}
