import { USER_STATUS } from '@lowcodejs/shared'
import type { JWTPayload, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import { seedTrashedUser, seedUser } from '#tests/user-fixtures'

import AuthenticationSessionRefreshTokenUseCase from './refresh-token.use-case'

type Payload = Parameters<
  AuthenticationSessionRefreshTokenUseCase['execute']
>[0]

function setup(
  users: UserMemoryRepository,
): AuthenticationSessionRefreshTokenUseCase {
  return configureServiceTest({
    service: AuthenticationSessionRefreshTokenUseCase,
    mocks: [
      provide(UserRepository, users),
      provide(SessionService, {
        isCurrentGeneration: (
          user: User,
          token: Pick<JWTPayload, 'sessionVersion'>,
        ): boolean => (token.sessionVersion ?? 0) === user.sessionVersion,
      }),
    ],
  })
}

function payload(_id: string, sessionVersion: number): Payload {
  return { locale: 'pt-BR', _id, sessionVersion }
}

describe('authentication > refresh-token', () => {
  it('renews the session of an enabled account of the current generation', async () => {
    const users = new UserMemoryRepository()
    const user = await seedUser(users)

    const result = await setup(users).execute(payload(user.id, 0))

    expect(result.value).toMatchObject({ _id: user.id })
  })

  it('refuses a disabled account, an old generation and a trashed account', async () => {
    const users = new UserMemoryRepository()
    const disabled = await seedUser(users, { status: USER_STATUS.INACTIVE })
    const renewed = await seedUser(users)
    renewed.changePassword('hash:new')
    await users.save(renewed)
    const trashed = await seedTrashedUser(users)

    const inactive = await setup(users).execute(payload(disabled.id, 1))
    const old = await setup(users).execute(payload(renewed.id, 0))
    const gone = await setup(users).execute(payload(trashed.id, 1))

    expect(inactive.value).toMatchObject({ status: 401, code: 'USER_INACTIVE' })
    expect(old.value).toMatchObject({ status: 401, code: 'SESSION_REVOKED' })
    expect(gone.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })
})
