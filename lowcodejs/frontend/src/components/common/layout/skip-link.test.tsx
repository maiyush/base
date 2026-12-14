// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { MAIN_CONTENT_ID, SkipLink } from './skip-link'

describe('SkipLink', () => {
  it('points to the main landmark id', () => {
    render(<SkipLink />)

    const link = screen.getByRole('link', { name: 'Pular para o conteúdo' })
    expect(link.getAttribute('href')).toBe(`#${MAIN_CONTENT_ID}`)
  })

  it('is the first focusable element so Tab reaches it before the shell', () => {
    render(
      <>
        <SkipLink />
        <button type="button">menu</button>
        <main
          id={MAIN_CONTENT_ID}
          tabIndex={-1}
        />
      </>,
    )

    const first = document.querySelector('a, button')
    expect(first?.getAttribute('data-slot')).toBe('skip-link')
    expect(document.getElementById(MAIN_CONTENT_ID)).not.toBeNull()
  })
})
