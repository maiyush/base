// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { consumePendingToast, setPendingToast } from '#/lib/pending-toast'

vi.mock('sonner', () => ({ toast: { success: vi.fn() } }))

const success = vi.mocked(toast.success)

describe('pending-toast (FE-094)', () => {
  beforeEach(() => {
    window.sessionStorage.clear()
    success.mockClear()
  })

  it('the toast stored before the reload shows on the next load, once', () => {
    setPendingToast({
      title: 'Conta removida com sucesso!',
      description: 'Outra conta segue ativa.',
    })

    consumePendingToast()
    consumePendingToast()

    expect(success).toHaveBeenCalledTimes(1)
    expect(success).toHaveBeenCalledWith('Conta removida com sucesso!', {
      description: 'Outra conta segue ativa.',
    })
  })

  it('with nothing stored, or with garbage, shows nothing', () => {
    consumePendingToast()
    window.sessionStorage.setItem('lowcodejs:pending-toast', '{"x":1}')
    consumePendingToast()

    expect(success).not.toHaveBeenCalled()
  })
})
