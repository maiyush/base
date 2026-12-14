import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { PasswordContract } from '#services/password/password.contract'
import { provide } from '#tests/di-fixtures'
import { seedTrashedUser, seedUser } from '#tests/user-fixtures'

import AuthenticationSessionSignInUseCase from './sign-in.use-case'

/** The hashes the password service was asked to compare against. */
type Compared = string[]

function setup(
  users: UserMemoryRepository,
  compared: Compared = [],
): AuthenticationSessionSignInUseCase {
  return configureServiceTest({
    service: AuthenticationSessionSignInUseCase,
    mocks: [
      provide(UserRepository, users),
      provide(PasswordContract, {
        compare: async (plain: string, hash: string): Promise<boolean> => {
          compared.push(hash)
          return hash === `hash:${plain}`
        },
      }),
    ],
  })
}

const CREDENTIALS = { email: 'ana@example.com', password: 'S3nha@123A' }

describe('authentication > sign-in', () => {
  it('answers the account, groups loaded and no hash', async () => {
    const users = new UserMemoryRepository()
    const user = await seedUser(users, {
      email: 'ana@example.com',
      password: 'hash:S3nha@123A',
    })

    const result = await setup(users).execute({
      ...CREDENTIALS,
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({ _id: user.id, password: '' })
  })

  it('a wrong password and an unknown e-mail answer the same, both paying the compare', async () => {
    const users = new UserMemoryRepository()
    await seedUser(users, {
      email: 'ana@example.com',
      password: 'hash:outra',
    })
    const compared: Compared = []

    const wrong = await setup(users, compared).execute({
      ...CREDENTIALS,
      locale: 'pt-BR',
    })
    const unknown = await setup(users, compared).execute({
      locale: 'pt-BR',
      ...CREDENTIALS,
      email: 'ninguem@example.com',
    })

    expect(wrong.value).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    })
    expect(unknown.value).toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    })
    expect(compared).toHaveLength(2)
    expect(compared[1]).toMatch(/^\$2b\$12\$/)
  })

  it('an account in the trash does not sign in', async () => {
    const users = new UserMemoryRepository()
    await seedTrashedUser(users, {
      email: 'ana@example.com',
      password: 'hash:S3nha@123A',
    })

    const result = await setup(users).execute({
      ...CREDENTIALS,
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({ code: 'INVALID_CREDENTIALS' })
  })

  it('a disabled account is refused only after the right password', async () => {
    const users = new UserMemoryRepository()
    await seedUser(users, {
      email: 'ana@example.com',
      password: 'hash:S3nha@123A',
      status: USER_STATUS.INACTIVE,
    })

    const right = await setup(users).execute({
      ...CREDENTIALS,
      locale: 'pt-BR',
    })
    const wrong = await setup(users).execute({
      locale: 'pt-BR',
      ...CREDENTIALS,
      password: 'errada',
    })

    expect(right.value).toMatchObject({ status: 401, code: 'USER_INACTIVE' })
    expect(wrong.value).toMatchObject({ code: 'INVALID_CREDENTIALS' })
  })
})
