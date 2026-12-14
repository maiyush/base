// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'

import { useTriggerDialog } from './use-open-on-request'

function RowWithEditDialog(): React.JSX.Element {
  const edit = useTriggerDialog()
  return (
    <>
      <button
        type="button"
        onClick={edit.open}
      >
        Linha
      </button>
      <Dialog handle={edit.handle}>
        <DialogTrigger
          handle={edit.handle}
          id={edit.triggerId}
        >
          Editar
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Editar item</DialogTitle>
        </DialogContent>
      </Dialog>
    </>
  )
}

describe('useTriggerDialog', () => {
  it('opens the dialog as its visible trigger from somewhere else', async () => {
    render(<RowWithEditDialog />)
    fireEvent.click(screen.getByRole('button', { name: 'Linha' }))

    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(
      screen
        .getByRole('button', { name: 'Editar', hidden: true })
        .getAttribute('aria-expanded'),
    ).toBe('true')
  })
})
