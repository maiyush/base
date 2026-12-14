import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import {
  liveAccount,
  storedAccount,
  StubSession,
} from '#tests/session-fixtures'

import AuthenticationSessionAccountsUseCase from './accounts.use-case'

function setup(): {
  readonly session: StubSession
  readonly useCase: AuthenticationSessionAccountsUseCase
} {
  const session = new StubSession()
  return {
    session,
    useCase: configureServiceTest({
      service: AuthenticationSessionAccountsUseCase,
      mocks: [provide(SessionService, session)],
    }),
  }
}

describe('authentication > accounts', () => {
  it('lists the accounts that hold and keeps the inactive ones for the cookie', async () => {
    const { session, useCase } = setup()
    const active = liveAccount(session, 'ana')
    const other = liveAccount(session, 'bia')

    const result = await useCase.execute({
      locale: 'pt-BR',
      activeId: 'ana',
      accounts: [active, other, storedAccount('gone')],
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.activeAccountId).toBe('ana')
    expect(result.value.accounts.map((account) => account._id)).toEqual([
      'ana',
      'bia',
    ])
    expect(result.value.sessions).toEqual({ bia: 'refresh-bia' })
  })

  it('drops the active mark when the active account no longer holds', async () => {
    const { session, useCase } = setup()
    const other = liveAccount(session, 'bia')

    const result = await useCase.execute({
      locale: 'pt-BR',
      activeId: 'ana',
      accounts: [storedAccount('ana'), other],
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.activeAccountId).toBeNull()
    expect(result.value.sessions).toEqual({ bia: 'refresh-bia' })
  })
})
