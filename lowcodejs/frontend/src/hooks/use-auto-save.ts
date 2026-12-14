import React from 'react'

import { createSaveRunner } from '#/lib/save-runner'
import type { SaveRunner } from '#/lib/save-runner'

/**
 * `draft` is "saved as draft". `incomplete` and `unsaved` belong to the screen (the
 * hook never produces them): saving was blocked by a missing required field, or the
 * published record has an edit that only "Salvar" writes.
 */
export type AutoSaveStatus =
  'idle' | 'saving' | 'saved' | 'draft' | 'incomplete' | 'unsaved' | 'error'

type UseAutoSaveOptions = {
  onSave: () => Promise<void>
  isDraft: boolean
  canSave?: () => boolean
  debounceMs?: number
  intervalMs?: number
  isDirty?: () => boolean
}

type UseAutoSaveReturn = {
  status: AutoSaveStatus
  lastSavedAt: Date | null
  triggerSave: () => void
  cancelPending: () => void
  /**
   * Saves now, in the same queue as auto-save (never in parallel with it), and
   * rejects if the save fails. For whoever needs the result, such as ensuring the
   * parent record before a group item.
   */
  saveNow: () => Promise<void>
}

// Short debounce: triggerSave is called on field blur, not per keystroke.
// It only coalesces an immediate blur+refocus (e.g. tab between fields).
const DEFAULT_DEBOUNCE_MS = 300
// Periodic save fallback.
const DEFAULT_INTERVAL_MS = 30_000

export function useAutoSave({
  onSave,
  isDraft,
  canSave,
  isDirty,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  intervalMs = DEFAULT_INTERVAL_MS,
}: UseAutoSaveOptions): UseAutoSaveReturn {
  const [status, setStatus] = React.useState<AutoSaveStatus>('idle')
  const [lastSavedAt, setLastSavedAt] = React.useState<Date | null>(null)

  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const onSaveRef = React.useRef(onSave)
  const canSaveRef = React.useRef(canSave)
  const isDirtyRef = React.useRef(isDirty)

  React.useEffect((): void => {
    onSaveRef.current = onSave
    canSaveRef.current = canSave
    isDirtyRef.current = isDirty
  }, [onSave, canSave, isDirty])

  // One save at a time, and a request that arrives with another in flight runs after it
  // instead of being discarded (`lib/save-runner.ts`). The runner reads `onSave`
  // through the ref, so the resend uses the current form. Created the first
  // time a save or the interval asks, never in render: the runner keeps the
  // ref, and refs are not read in render
  // (react.dev/reference/eslint-plugin-react-hooks/lints/refs).
  const runnerRef = React.useRef<SaveRunner | null>(null)

  function runner(): SaveRunner {
    // `if`, not `??=`: compiler 1.0 does not compile `??=` (BuildHIR).
    if (runnerRef.current === null) {
      runnerRef.current = createSaveRunner((): Promise<void> =>
        onSaveRef.current(),
      )
    }
    return runnerRef.current
  }

  async function saveNow(): Promise<void> {
    setStatus('saving')
    try {
      await runner().run()
    } catch (error) {
      setStatus('error')
      throw error
    }
    setLastSavedAt(new Date())
    setStatus('saved')
  }

  async function performSave(): Promise<void> {
    if (canSaveRef.current && !canSaveRef.current()) return
    try {
      await saveNow()
    } catch {
      // The status already became 'error'; auto-save has nobody else to tell.
    }
  }

  function cancelPending(): void {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
  }

  // No `canSave` check here: whoever calls from the form `watch` is
  // inside `onChange`, before the render that turns on `isDirty`, and the ref still
  // has the previous render's `canSave`; a pasted value (a single change) did not
  // save until blur. `performSave` checks when the debounce fires, with the
  // ref already updated.
  function triggerSave(): void {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
    }
    debounceRef.current = setTimeout((): void => {
      debounceRef.current = null
      void performSave()
    }, debounceMs)
  }

  // The interval and unmount call save through an effect event: they read the
  // current render's save without entering the effects' deps, which only recreate the
  // timer when the interval changes (react.dev/reference/react/useEffectEvent).
  const periodicSave = React.useEffectEvent((): void => {
    if (runner().isRunning()) return
    if (debounceRef.current) return
    if (isDirtyRef.current && !isDirtyRef.current()) return
    if (canSaveRef.current && !canSaveRef.current()) return
    void performSave()
  })

  const flushPending = React.useEffectEvent((): void => {
    if (!debounceRef.current) return
    clearTimeout(debounceRef.current)
    debounceRef.current = null
    void performSave()
  })

  React.useEffect((): (() => void) => {
    const interval = setInterval((): void => periodicSave(), intervalMs)
    return (): void => clearInterval(interval)
  }, [intervalMs])

  // Unmounting with a scheduled save saves right away, instead of throwing the last
  // edit away. Whoever wants to discard (abandoned draft) calls
  // `cancelPending` before leaving.
  React.useEffect((): (() => void) => {
    return (): void => flushPending()
  }, [])

  // "Saved" or "draft" comes from the `isDraft` the form reports, in render, with no
  // effect to reconcile (react.dev/learn/you-might-not-need-an-effect).
  let shownStatus = status
  if (status === 'saved' && isDraft) shownStatus = 'draft'

  return {
    status: shownStatus,
    lastSavedAt,
    triggerSave,
    cancelPending,
    saveNow,
  }
}
