// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from './dialog'

/**
 * Form dialogs rely on the popup's default `initialFocus` (first tabbable
 * element) instead of a focus-on-mount ref on the first field: the close
 * button renders after the content, so the first field gets the focus.
 */
describe('DialogContent initial focus', () => {
  it('focuses the first field of the form when it opens', async () => {
    const user = userEvent.setup()
    render(
      <Dialog>
        <DialogTrigger>Novo</DialogTrigger>
        <DialogContent>
          <DialogTitle>Nova seção</DialogTitle>
          <DialogDescription>Criar seção na raiz.</DialogDescription>
          <label htmlFor="first">Nome</label>
          <input id="first" />
          <label htmlFor="second">Descrição</label>
          <input id="second" />
        </DialogContent>
      </Dialog>,
    )

    await user.click(screen.getByRole('button', { name: 'Novo' }))

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Nome'))
    })
  })
})
