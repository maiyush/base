// @vitest-environment jsdom
import { QueryClient } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SetupStepStatusResponse } from '@lowcodejs/shared'

import { confirmSetupSecret } from './-secret-check'

type Status = Pick<SetupStepStatusResponse, 'completed' | 'currentStep'>

const status = vi.hoisted((): { current: Status } => ({
  current: { completed: false, currentStep: null },
}))

vi.mock('#/integrations/tanstack-query/queries/setting', () => ({
  setupStatusQueryOptions: (): {
    queryKey: Array<string>
    queryFn: () => Status
  } => ({
    queryKey: ['setup', 'status'],
    queryFn: (): Status => status.current,
  }),
}))

const KEY = 'lcjs:setup-secret'

afterEach(() => {
  sessionStorage.clear()
})

/**
 * The wizard layout opened because there was something in `sessionStorage` (F10-05): an
 * old, wrong or planted secret showed the steps. On load, the stored secret
 * goes through the server, which only counts the current step with the right one.
 */
describe('confirmSetupSecret', () => {
  it('without a stored secret, stays locked without asking the server', async () => {
    expect(await confirmSetupSecret(new QueryClient())).toBe(false)
  })

  it('opens when the server accepts the stored secret', async () => {
    sessionStorage.setItem(KEY, 'certo')
    status.current = { completed: false, currentStep: 'name' }

    expect(await confirmSetupSecret(new QueryClient())).toBe(true)
    expect(sessionStorage.getItem(KEY)).toBe('certo')
  })

  it('locks and forgets the secret the server does not accept', async () => {
    sessionStorage.setItem(KEY, 'errado')
    status.current = { completed: false, currentStep: null }

    expect(await confirmSetupSecret(new QueryClient())).toBe(false)
    expect(sessionStorage.getItem(KEY)).toBeNull()
  })
})
