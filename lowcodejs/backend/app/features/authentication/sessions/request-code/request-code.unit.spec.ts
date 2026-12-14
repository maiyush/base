import { TOKEN_STATUS, TOKEN_PURPOSE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import AuthenticationSessionRequestCodeUseCase, {
  RECOVERY_CODE_DIGITS,
} from '#features/authentication/sessions/request-code/request-code.use-case'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import ValidationTokenService from '#services/validation-token/validation-token.service'
import { fromContainer, provide } from '#tests/di-fixtures'
import { seedTrashedUser, seedUser } from '#tests/user-fixtures'

const subject = fromContainer<AuthenticationSessionRequestCodeUseCase>(
  AuthenticationSessionRequestCodeUseCase,
)

/**
 * The recovery code: width and uniformity.
 *
 * Against the code prior to this phase the first `expect` fails — it was six
 * digits, and `randomInt(100000, 1000000)` never emitted a leading zero,
 * so the useful space was even smaller than 10^6.
 */
describe('generateRecoveryCode', () => {
  it('has eight digits, always', () => {
    expect(RECOVERY_CODE_DIGITS).toBe(8)

    for (let index = 0; index < 500; index++) {
      expect(subject().generateRecoveryCode()).toMatch(/^\d{8}$/)
    }
  })

  it('uses the whole range, including what starts with zero', () => {
    const codes = new Set<string>()
    let leadingZero = false

    for (let index = 0; index < 5000; index++) {
      const code = subject().generateRecoveryCode()
      codes.add(code)
      if (code.startsWith('0')) leadingZero = true
    }

    // One repetition in 5000 draws over 10^8 is **not** unlikely: by the
    // birthday paradox, P(collision) = 1 - e^(-5000^2 / 2*10^8) ~ 11.8%.
    // Requiring 5000 distinct values left the test red in about one run out of
    // eight, with the generator perfectly correct - and the previous version of this
    // comment claimed the opposite.
    //
    // What gives away a stuck generator is excess collision, not its
    // existence. With 0.125 expected collisions, seeing ten or more has a probability
    // below 1e-15; a generator with a truncated range blows past that by far.
    expect(codes.size).toBeGreaterThanOrEqual(4990)
    // ~10% of the values start with zero; seeing none in 5000 means
    // the range is truncated, which was the case of `randomInt(100000, 1000000)`.
    expect(leadingZero).toBe(true)
  })
})

const USER_ID = '0000000000000000000000aa'
const RECOVERY = TOKEN_PURPOSE.PASSWORD_RECOVERY

/** Records the codes the e-mail would carry. */
class EmailQueueDouble {
  readonly codes: string[] = []

  async enqueueAccountEmail(input: { data: { code?: string } }): Promise<void> {
    if (input.data.code) this.codes.push(input.data.code)
  }
}

function build(
  tokens: ValidationTokenMemoryRepository,
  emails: EmailQueueDouble,
  users: UserMemoryRepository,
): AuthenticationSessionRequestCodeUseCase {
  return configureServiceTest({
    service: AuthenticationSessionRequestCodeUseCase,
    mocks: [
      provide(ValidationTokenRepository, tokens),
      provide(ValidationTokenService, {
        hashCode: (code: string): string => `hash:${code}`,
      }),
      provide(MailQueueContract, emails),
      provide(UserRepository, users),
    ],
  })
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

describe('request-code', () => {
  const ACCOUNT = { id: USER_ID, name: 'Ana', email: 'ana@example.com' }

  /** The account of `ACCOUNT` in a fresh memory repository. */
  async function withAccount(): Promise<UserMemoryRepository> {
    const users = new UserMemoryRepository()
    await seedUser(users, ACCOUNT)
    return users
  }

  it('stores the hash of the code sent and retires the previous one', async () => {
    const tokens = new ValidationTokenMemoryRepository()
    const emails = new EmailQueueDouble()
    const useCase = build(tokens, emails, await withAccount())

    await useCase.execute({ locale: 'pt-BR', email: ACCOUNT.email })
    const result = await useCase.execute({
      locale: 'pt-BR',
      email: ACCOUNT.email,
    })

    expect(result.isRight()).toBe(true)
    const [first = '', second = ''] = emails.codes
    expect(await statusOf(tokens, first)).toBe(TOKEN_STATUS.EXPIRED)
    expect(await statusOf(tokens, second)).toBe(TOKEN_STATUS.REQUESTED)
  })

  it('answers the same for an unknown e-mail, storing and sending nothing', async () => {
    const tokens = new ValidationTokenMemoryRepository()
    const emails = new EmailQueueDouble()

    const result = await build(tokens, emails, await withAccount()).execute({
      locale: 'pt-BR',
      email: 'ninguem@example.com',
    })

    expect(result.isRight()).toBe(true)
    expect(emails.codes).toEqual([])
    // No id was drawn: nothing was stored.
    expect(tokens.nextId()).toBe('000000000000000000000001')
  })

  it('sends nothing to an account in the trash', async () => {
    const tokens = new ValidationTokenMemoryRepository()
    const emails = new EmailQueueDouble()
    const users = new UserMemoryRepository()
    await seedTrashedUser(users, ACCOUNT)

    const result = await build(tokens, emails, users).execute({
      locale: 'pt-BR',
      email: ACCOUNT.email,
    })

    expect(result.isRight()).toBe(true)
    expect(emails.codes).toEqual([])
  })
})
