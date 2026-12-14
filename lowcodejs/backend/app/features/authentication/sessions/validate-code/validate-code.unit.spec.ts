import { TOKEN_STATUS, USER_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import AuthenticationSessionValidateCodeUseCase from '#features/authentication/sessions/validate-code/validate-code.use-case'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import ValidationTokenService from '#services/validation-token/validation-token.service'
import { provide } from '#tests/di-fixtures'
import { seedUser } from '#tests/user-fixtures'

const NOW = new Date('2026-10-16T12:00:00.000Z')
const MINUTE = 60 * 1000
const USER_ID = '0000000000000000000000aa'
const RECOVERY = TOKEN_PURPOSE.PASSWORD_RECOVERY

/** The account the e-mail resolves to, in a fresh memory repository. */
async function accounts(
  status: ValueOf<typeof USER_STATUS>,
): Promise<UserMemoryRepository> {
  const users = new UserMemoryRepository()
  await seedUser(users, { id: USER_ID, email: 'ana@example.com', status })
  return users
}

/** The per-account attempt quota: always allowed, and records the reset. */
class AttemptsDouble {
  resets = 0
  constructor(private readonly allowed: boolean = true) {}

  async peek(): Promise<{ allowed: boolean }> {
    return { allowed: true }
  }

  async consume(): Promise<{ allowed: boolean }> {
    return { allowed: this.allowed }
  }

  async reset(): Promise<void> {
    this.resets += 1
  }
}

const HASHER = {
  hashCode: (code: string): string => `hash:${code}`,
}

async function build(
  tokens: ValidationTokenMemoryRepository,
  options: {
    status?: ValueOf<typeof USER_STATUS>
    attempts?: AttemptsDouble
  } = {},
): Promise<AuthenticationSessionValidateCodeUseCase> {
  return configureServiceTest({
    service: AuthenticationSessionValidateCodeUseCase,
    mocks: [
      provide(ValidationTokenRepository, tokens),
      provide(ValidationTokenService, HASHER),
      provide(RateLimitContract, options.attempts ?? new AttemptsDouble()),
      provide(
        UserRepository,
        await accounts(options.status ?? USER_STATUS.ACTIVE),
      ),
      provide(DateContract, new DateFake(NOW)),
    ],
  })
}

/** A code asked at the repository clock, stored with the given status. */
async function seed(
  tokens: ValidationTokenMemoryRepository,
  code: string,
  status: ValueOf<typeof TOKEN_STATUS> = TOKEN_STATUS.REQUESTED,
): Promise<void> {
  const token = ValidationToken.create({
    id: tokens.nextId(),
    user: USER_ID,
    code: `hash:${code}`,
    purpose: RECOVERY,
  })
  await tokens.create(token)
  if (status === TOKEN_STATUS.EXPIRED)
    await tokens.expireRequested(USER_ID, RECOVERY)
  if (status === TOKEN_STATUS.VALIDATED) {
    token.redeem(NOW)
    await tokens.claim(token)
  }
}

async function statusOf(
  tokens: ValidationTokenMemoryRepository,
  code: string,
): Promise<string | undefined> {
  const found = await tokens.findByCode({
    user: USER_ID,
    code: `hash:${code}`,
    purpose: RECOVERY,
  })
  return found?.snapshot().status
}

function payload(code: string): { email: string; code: string } {
  return { email: 'ana@example.com', code }
}

describe('validate-code', () => {
  it('validates a live code and resets the quota', async () => {
    const tokens = new ValidationTokenMemoryRepository(
      new Date(NOW.getTime() - 5 * MINUTE),
    )
    await seed(tokens, '12345678')
    const attempts = new AttemptsDouble()

    const result = await (
      await build(tokens, { attempts })
    ).execute({ ...payload('12345678'), locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    expect(await statusOf(tokens, '12345678')).toBe(TOKEN_STATUS.VALIDATED)
    expect(attempts.resets).toBe(1)
  })

  it('answers 404 for a wrong code', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    await seed(tokens, '12345678')

    const result = await (
      await build(tokens)
    ).execute({ ...payload('00000000'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe(
      'VALIDATION_TOKEN_NOT_FOUND',
    )
    expect(await statusOf(tokens, '12345678')).toBe(TOKEN_STATUS.REQUESTED)
  })

  it('answers 429 and retires the live code when the quota runs out', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    await seed(tokens, '12345678')

    const result = await (
      await build(tokens, {
        attempts: new AttemptsDouble(false),
      })
    ).execute({ ...payload('00000000'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe('TOO_MANY_REQUESTS')
    expect(await statusOf(tokens, '12345678')).toBe(TOKEN_STATUS.EXPIRED)
  })

  it('answers 409 for a code already used', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    await seed(tokens, '12345678', TOKEN_STATUS.VALIDATED)

    const result = await (
      await build(tokens)
    ).execute({ ...payload('12345678'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe(
      'VALIDATION_TOKEN_ALREADY_USED',
    )
    expect(result.isLeft() && result.value.status).toBe(409)
  })

  it('answers 410 for an expired code', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    await seed(tokens, '12345678', TOKEN_STATUS.EXPIRED)

    const result = await (
      await build(tokens)
    ).execute({ ...payload('12345678'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe(
      'VALIDATION_TOKEN_EXPIRED',
    )
    expect(result.isLeft() && result.value.status).toBe(410)
  })

  it('answers 410 and stores the expiry of a code past its lifetime', async () => {
    const tokens = new ValidationTokenMemoryRepository(
      new Date(NOW.getTime() - 11 * MINUTE),
    )
    await seed(tokens, '12345678')

    const result = await (
      await build(tokens)
    ).execute({ ...payload('12345678'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe(
      'VALIDATION_TOKEN_EXPIRED',
    )
    expect(await statusOf(tokens, '12345678')).toBe(TOKEN_STATUS.EXPIRED)
  })

  it('answers 401 for an inactive account without burning the code', async () => {
    const tokens = new ValidationTokenMemoryRepository(NOW)
    await seed(tokens, '12345678')

    const result = await (
      await build(tokens, {
        status: USER_STATUS.INACTIVE,
      })
    ).execute({ ...payload('12345678'), locale: 'pt-BR' })

    expect(result.isLeft() && result.value.code).toBe('USER_INACTIVE')
    expect(await statusOf(tokens, '12345678')).toBe(TOKEN_STATUS.REQUESTED)
  })
})
