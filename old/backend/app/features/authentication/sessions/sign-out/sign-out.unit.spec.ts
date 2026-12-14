import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import {
  liveAccount,
  storedAccount,
  StubSession,
} from '#tests/session-fixtures'

import AuthenticationSessionSignOutUseCase from './sign-out.use-case'

function setup(): {
  readonly session: StubSession
  readonly useCase: AuthenticationSessionSignOutUseCase
} {
  const session = new StubSession()
  return {
    session,
    useCase: configureServiceTest({
      service: AuthenticationSessionSignOutUseCase,
      mocks: [provide(SessionService, session)],
    }),
  }
}

describe('authentication > sign-out', () => {
  it('promotes the first account that still holds and keeps the rest', async () => {
    const { session, useCase } = setup()
    const gone = storedAccount('gone')
    const next = liveAccount(session, 'ana')
    const rest = liveAccount(session, 'bia')

    const result = await useCase.execute({
      locale: 'pt-BR',
      accounts: [gone, next, rest],
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.next?.account).toBe(next)
    expect(result.value.next?.user._id).toBe('ana')
    expect(result.value.sessions).toEqual({ bia: 'refresh-bia' })
    expect([...session.spent]).toEqual(['refresh-ana'])
  })

  it('skips an account whose refresh was already spent and drops its family', async () => {
    const { session, useCase } = setup()
    const copied = liveAccount(session, 'ana')
    session.spent.add('refresh-ana')
    const next = liveAccount(session, 'bia')

    const result = await useCase.execute({
      locale: 'pt-BR',
      accounts: [copied, next],
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.next?.account).toBe(next)
    expect(session.revoked).toEqual(['ana'])
  })

  it('answers no next account when none holds', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      accounts: [storedAccount('ana')],
    })

    expect(result.value).toEqual({ next: null, sessions: {} })
  })
})
