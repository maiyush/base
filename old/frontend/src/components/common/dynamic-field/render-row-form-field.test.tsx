// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useSaveOnChangeForm } from './render-row-form-field'

describe('useSaveOnChangeForm', () => {
  // FLD-05 (TASKS 20.41): the group item card gates its auto-save on
  // `isDirty`. Read from `form.formState` inside the hook, the React Compiler
  // memoized it (stable `form`) and it stayed `false`: the card never saved.
  it('isDirty turns true after a value changes, and the change triggers a save', () => {
    const { result } = renderHook(() => useSaveOnChangeForm({ nome: '' }, []))
    const trigger = vi.fn()
    result.current.triggerSaveRef.current = trigger
    expect(result.current.isDirty).toBe(false)

    act(() => {
      result.current.form.setValue('nome', 'Item 1', { shouldDirty: true })
    })

    expect(result.current.isDirty).toBe(true)
    expect(trigger).toHaveBeenCalled()
  })
})
