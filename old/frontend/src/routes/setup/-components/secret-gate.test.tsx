// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SetupStepStatusResponse } from '@lowcodejs/shared'

import { SecretGate } from './secret-gate'

type Status = Pick<SetupStepStatusResponse, 'completed' | 'currentStep'>

const status = vi.hoisted((): { current: Status; calls: number } => ({
  current: { completed: false, currentStep: null },
  calls: 0,
}))

vi.mock('#/integrations/tanstack-query/queries/setting', () => ({
  setupStatusQueryOptions: (): {
    queryKey: Array<string>
    queryFn: () => Status
  } => ({
    queryKey: ['setup', 'status'],
    queryFn: (): Status => {
      status.calls += 1
      return status.current
    },
  }),
}))

function submit(secret: string): ReturnType<typeof vi.fn> {
  const onUnlock = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SecretGate onUnlock={onUnlock} />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText('Segredo'), {
    target: { value: secret },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
  return onUnlock
}

afterEach(() => {
  sessionStorage.clear()
})

describe('SecretGate', () => {
  it('opens the wizard when the server accepts the secret', async () => {
    status.current = { completed: false, currentStep: 'name' }
    const onUnlock = submit('right-secret')

    await waitFor(() => expect(onUnlock).toHaveBeenCalled())
    expect(sessionStorage.getItem('lcjs:setup-secret')).toBe('right-secret')
  })

  it('stays locked and forgets a secret the server does not accept', async () => {
    status.current = { completed: false, currentStep: null }
    const onUnlock = submit('anything')

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(onUnlock).not.toHaveBeenCalled()
    expect(sessionStorage.getItem('lcjs:setup-secret')).toBeNull()
  })

  it('a second submit while the check is in flight does not check again', async () => {
    status.current = { completed: false, currentStep: 'name' }
    status.calls = 0
    const onUnlock = submit('right-secret')
    fireEvent.click(screen.getByRole('button', { name: /Continuar/ }))

    await waitFor(() => expect(onUnlock).toHaveBeenCalled())
    expect(onUnlock).toHaveBeenCalledTimes(1)
    expect(status.calls).toBe(1)
  })
})
