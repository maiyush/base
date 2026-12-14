import { TOKEN_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import AuthenticationSessionResetPasswordUseCase from '#features/authentication/sessions/reset-password/reset-password.use-case'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedUser } from '#tests/user-fixtures'

const NOW = new Date('2026-10-16T12:00:00.000Z')
const MINUTE = 60 * 1000
const USER_ID = '0000000000000000000000aa'
const RECOVERY = TOKEN_PURPOSE.PASSWORD_RECOVERY

const PASSWORDS = {
  hash: async (plain: string): Promise<string> => `hash:${plain}`,
}

/** The account the code belongs to, in a fresh memory repository. */
async function accounts(): Promise<UserMemoryRepository> {
  const users = new UserMemoryRepository()
  await seedUser(users, {
    id: USER_ID,
    email: 'ana@example.com',
    password: 'hash:old',
  })
  return users
}

/** The stored hash and session generation of the account. */
async function credentialOf(
  users: UserMemoryRepository,
): Promise<{ password: string; sessionVersion: number } | undefined> {
  const state = (await users.findActiveById(USER_ID))?.snapshot()
  if (!state) return undefined
  return { password: state.password, sessionVersion: state.sessionVersion }
}

const EMAIL_QUEUE = {
  enqueueAccountEmail: async (): Promise<void> => undefined,
}

function build(
  tokens: ValidationTokenMemoryRepository,
  users: UserMemoryRepository,
): AuthenticationSessionResetPasswordUseCase {
  return configureServiceTest({
    service: AuthenticationSessionResetPasswordUseCase,
    mocks: [
      provide(ValidationTokenRepository, tokens),
      provide(UserRepository, users),
      provide(PasswordContract, PASSWORDS),
      provide(MailQueueContract, EMAIL_QUEUE),
      provide(DateContract, new DateFake(NOW)),
    ],
  })
}

/** A code validated at the repository clock. */
async function seedValidated(
  tokens: ValidationTokenMemoryRepository,
): Promise<void> {
  const token = ValidationToken.create({
    id: tokens.nextId(),
    user: USER_ID,
    code: 'hash',
    purpose: RECOVERY,
  })
  await tokens.create(token)
  token.redeem(NOW)
  await tokens.claim(token)
}

async function statusOf(
  tokens: ValidationTokenMemoryRepository,
): Promise<string | undefined> {
  const found = await tokens.findByCode({
    user: USER_ID,
    code: 'hash',
    purpose: RECOVERY,
  })
  return found?.snapshot().status
}

const PAYLOAD = { actor: actorOf(USER_ID), password: 'S3nha@123A' }

describe('reset-password', () => {
  it('spends the validated code and changes the password', async () => {
    const tokens = new ValidationTokenMemoryRepository(
      new Date(NOW.getTime() - 5 * MINUTE),
    )
    await seedValidated(tokens)
    const users = await accounts()

    const result = await build(tokens, users).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    expect(await statusOf(tokens)).toBe(TOKEN_STATUS.EXPIRED)
    expect(await credentialOf(users)).toEqual({
      password: 'hash:S3nha@123A',
      sessionVersion: 1,
    })
  })

  it('answers 403 without a validated code', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    const users = await accounts()

    const result = await build(tokens, users).execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'RECOVERY_CODE_NOT_VALIDATED',
    )
    expect(await credentialOf(users)).toEqual({
      password: 'hash:old',
      sessionVersion: 0,
    })
  })

  it('answers 403 for a validation older than the code lifetime', async () => {
    const tokens = new ValidationTokenMemoryRepository(
      new Date(NOW.getTime() - 11 * MINUTE),
    )
    await seedValidated(tokens)
    const users = await accounts()

    const result = await build(tokens, users).execute(PAYLOAD)

    expect(result.isLeft() && result.value.code).toBe(
      'RECOVERY_CODE_NOT_VALIDATED',
    )
    expect(await statusOf(tokens)).toBe(TOKEN_STATUS.VALIDATED)
    expect(await credentialOf(users)).toEqual({
      password: 'hash:old',
      sessionVersion: 0,
    })
  })

  it('answers 404 for an account that is not live', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)

    const result = await build(tokens, new UserMemoryRepository()).execute(
      PAYLOAD,
    )

    expect(result.isLeft() && result.value.code).toBe('USER_NOT_FOUND')
  })
})
