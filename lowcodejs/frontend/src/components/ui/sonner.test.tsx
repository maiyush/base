// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Toaster } from '#/components/ui/sonner'
import { writeThemeCookie } from '#/integrations/theme/get-theme'

describe('Toaster', () => {
  // jsdom has no `matchMedia`; with no theme chosen Sonner follows the system.
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: (): void => {},
      removeEventListener: (): void => {},
      addListener: (): void => {},
      removeListener: (): void => {},
    }))
  })

  it('stacks toasts in the bottom-left corner, away from header and sheet actions', async () => {
    const { container } = render(<Toaster />)

    await act(() => {
      toast.success('Tabela criada')
      return Promise.resolve()
    })

    const list = await waitFor(() => {
      const found = container.ownerDocument.querySelector(
        '[data-sonner-toaster]',
      )
      expect(found).not.toBeNull()
      return found
    })
    expect(list?.getAttribute('data-y-position')).toBe('bottom')
    expect(list?.getAttribute('data-x-position')).toBe('left')
  })

  it('follows the theme cookie, switching when it changes', async () => {
    writeThemeCookie('dark')
    const { container } = render(<Toaster />)

    await act(() => {
      toast('Salvo')
      return Promise.resolve()
    })
    const list = await waitFor(() => {
      const found = container.ownerDocument.querySelector(
        '[data-sonner-toaster]',
      )
      expect(found).not.toBeNull()
      return found
    })
    expect(list?.getAttribute('data-sonner-theme')).toBe('dark')

    act(() => writeThemeCookie('light'))
    await waitFor(() =>
      expect(list?.getAttribute('data-sonner-theme')).toBe('light'),
    )
  })
})
