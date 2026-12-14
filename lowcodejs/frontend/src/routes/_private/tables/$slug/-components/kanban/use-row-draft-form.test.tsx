// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { RowValues } from '#/lib/table'

import { useRowDraftForm } from './use-row-draft-form'

/**
 * The card form follows the server row without an effect: a refetch updates
 * the untouched fields and keeps the one being typed
 * (_doc-lib/react-hook-form.md#docs/useform, `values` + `keepDirtyValues`).
 */
describe('useRowDraftForm', () => {
  it('takes the new row on refetch and keeps what the user typed', () => {
    const { result, rerender } = renderHook(
      ({ values }: { values: RowValues }) => useRowDraftForm(values),
      { initialProps: { values: { titulo: 'A', status: 'aberto' } } },
    )

    act(() => {
      result.current.setValue('titulo', 'Rascunho', { shouldDirty: true })
    })
    rerender({ values: { titulo: 'B', status: 'fechado' } })

    expect(result.current.getValues()).toEqual({
      titulo: 'Rascunho',
      status: 'fechado',
    })
  })
})
