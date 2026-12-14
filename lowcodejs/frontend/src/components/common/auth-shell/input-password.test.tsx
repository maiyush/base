// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { InputPassword } from './input-password'

describe('InputPassword', () => {
  it('hides the password until the toggle shows it', () => {
    render(
      <InputPassword
        aria-label="Senha"
        subject="senha"
        toggleTestId="toggle"
      />,
    )
    const input = screen.getByLabelText('Senha')
    expect(input.getAttribute('type')).toBe('password')

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }))

    expect(input.getAttribute('type')).toBe('text')
    expect(screen.getByRole('button', { name: 'Ocultar senha' })).toBeTruthy()
  })
})
