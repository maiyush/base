// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { MoveButtons } from './move-buttons'

describe('MoveButtons', () => {
  it('moves the item back or forward, named in the button label', async () => {
    const onMove = vi.fn()
    render(
      <MoveButtons
        item="Doing"
        index={1}
        count={3}
        onMove={onMove}
      />,
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Mover Doing para cima' }),
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Mover Doing para baixo' }),
    )

    expect(onMove.mock.calls).toEqual([[-1], [1]])
  })

  it('turns off the button of the end the item is already at', () => {
    render(
      <MoveButtons
        item="Done"
        index={0}
        count={1}
        axis="horizontal"
        onMove={vi.fn()}
      />,
    )

    expect(
      screen.getByRole('button', { name: 'Mover Done para a esquerda' }),
    ).toHaveProperty('disabled', true)
    expect(
      screen.getByRole('button', { name: 'Mover Done para a direita' }),
    ).toHaveProperty('disabled', true)
  })
})
