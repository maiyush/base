// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { Button } from '#/components/ui/button'
import { Toggle } from '#/components/ui/toggle'
import { TOUCH_TARGET } from '#/lib/touch-target'

const SIZES = [
  'default',
  'xs',
  'sm',
  'lg',
  'icon',
  'icon-xs',
  'icon-sm',
  'icon-lg',
] as const

describe('Button touch target', () => {
  it.each(SIZES)(
    'size %s keeps its look and gets an invisible 44x44 area',
    (size) => {
      render(
        <Button
          size={size}
          aria-label="Fechar"
        />,
      )

      const classes = screen.getByRole('button').className.split(' ')
      for (const token of TOUCH_TARGET.split(' ')) {
        expect(classes).toContain(token)
      }
    },
  )

  it('the area is at least 44x44 and never smaller than the button', () => {
    expect(TOUCH_TARGET).toContain('after:min-h-11')
    expect(TOUCH_TARGET).toContain('after:min-w-11')
    expect(TOUCH_TARGET).toContain('after:size-full')
  })

  it('a positioned caller still wins over `relative`', () => {
    render(<Button className="absolute">x</Button>)

    const classes = screen.getByRole('button').className.split(' ')
    expect(classes).toContain('absolute')
    expect(classes).not.toContain('relative')
  })
})

describe('Toggle touch target', () => {
  it.each(['default', 'sm', 'lg'] as const)('size %s gets the area', (size) => {
    render(
      <Toggle
        size={size}
        aria-label="Negrito"
      />,
    )

    expect(screen.getByRole('button').className.split(' ')).toContain(
      'after:min-h-11',
    )
  })
})

describe('Button', () => {
  it('a submit button keeps the focus where it is on mousedown', () => {
    render(<Button type="submit">Salvar</Button>)

    // `fireEvent` answers false when the default was prevented.
    expect(fireEvent.mouseDown(screen.getByRole('button'))).toBe(false)
  })

  it('any other button keeps the default mousedown', () => {
    render(<Button type="button">Cancelar</Button>)

    expect(fireEvent.mouseDown(screen.getByRole('button'))).toBe(true)
  })

  it('still calls the mousedown handler the screen passed', () => {
    const onMouseDown = vi.fn()
    render(
      <Button
        type="submit"
        onMouseDown={onMouseDown}
      >
        Salvar
      </Button>,
    )

    fireEvent.mouseDown(screen.getByRole('button'))

    expect(onMouseDown).toHaveBeenCalledTimes(1)
  })

  it('a click right after an invalid field blurs still submits the form', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <input aria-label="Endpoint" />
        <Button type="submit">Salvar</Button>
      </form>,
    )
    const field = screen.getByLabelText('Endpoint')
    field.focus()

    const button = screen.getByRole('button')
    fireEvent.mouseDown(button)
    expect(document.activeElement).toBe(field)
    fireEvent.click(button)

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })
})
