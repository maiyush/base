// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { FormShellSubmit } from './form-shell-actions'
import { FormShellContext } from './form-shell-context'

describe('FormShellSubmit', () => {
  // MENU-01: the rich editor only hands its value over on blur (or after a
  // 300 ms debounce), and pressing the submit did not take the focus from it:
  // the form validated an empty value and nothing was sent.
  it('takes the focus from the field being edited before the submit', () => {
    const onPointerDown = vi.fn()
    render(
      <FormShellContext.Provider
        value={{
          formId: 'form-x',
          isPending: false,
          onBack: vi.fn(),
          onDiscard: vi.fn(),
        }}
      >
        <input aria-label="Campo" />
        <FormShellSubmit onPointerDown={onPointerDown}>Criar</FormShellSubmit>
      </FormShellContext.Provider>,
    )
    const field = screen.getByLabelText('Campo')
    field.focus()
    expect(document.activeElement).toBe(field)

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Criar' }))

    expect(document.activeElement).not.toBe(field)
    expect(onPointerDown).toHaveBeenCalled()
  })
})
