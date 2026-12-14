import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import {
  liveAccount,
  storedAccount,
  StubSession,
} from '#tests/session-fixtures'

import AuthenticationSessionSwitchAccountUseCase from './switch-account.use-case'

function setup(): {
  readonly session: StubSession
  readonly useCase: AuthenticationSessionSwitchAccountUseCase
} {
  const session = new StubSession()
  return {
    session,
    useCase: configureServiceTest({
      service: AuthenticationSessionSwitchAccountUseCase,
      mocks: [provide(SessionService, session)],
    }),
  }
}

describe('authentication > switch-account', () => {
  it('answers the target account and spends its stored refresh', async () => {
    const { session, useCase } = setup()
    const account = liveAccount(session, 'ana')

    const result = await useCase.execute({ locale: 'pt-BR', account })

    expect(result.value).toMatchObject({ _id: 'ana' })
    expect(session.spent.has('refresh-ana')).toBe(true)
  })

  it('answers 401 SESSION_REVOKED when the target session no longer holds', async () => {
    const { session, useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      account: storedAccount('ana'),
    })

    expect(result.value).toMatchObject({
      status: 401,
      code: 'SESSION_REVOKED',
    })
    expect(session.spent.size).toBe(0)
  })

  it('answers 401 and drops the family when the refresh was already spent', async () => {
    const { session, useCase } = setup()
    const account = liveAccount(session, 'ana')
    session.spent.add('refresh-ana')

    const result = await useCase.execute({ locale: 'pt-BR', account })

    expect(result.value).toMatchObject({
      status: 401,
      code: 'SESSION_REVOKED',
    })
    expect(session.revoked).toEqual(['ana'])
  })
})
