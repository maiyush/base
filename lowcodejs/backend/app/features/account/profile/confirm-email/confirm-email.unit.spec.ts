import { TOKEN_PURPOSE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ValidationToken } from '#domain/validation-token/validation-token.entity'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import ValidationTokenService from '#services/validation-token/validation-token.service'
import { actorOf } from '#tests/actor-fixtures'
import { fromContainer, provide } from '#tests/di-fixtures'
import { seedUser } from '#tests/user-fixtures'

import AccountProfileConfirmEmailUseCase from './confirm-email.use-case'

const hashing = fromContainer<ValidationTokenService>(ValidationTokenService)
const CODE = 'codigo-do-link-de-confirmacao'

type World = {
  users: UserMemoryRepository
  tokens: ValidationTokenMemoryRepository
  useCase: AccountProfileConfirmEmailUseCase
  id: string
}

/** An account that asked for `nova@example.com` and holds the live link `CODE`. */
async function world(
  options: { pending?: string | null; at?: Date } = {},
): Promise<World> {
  const users = new UserMemoryRepository()
  const tokens = new ValidationTokenMemoryRepository()
  const user = await seedUser(users, { email: 'ana@example.com' })
  const { pending = 'nova@example.com' } = options
  if (pending) {
    const entity = await users.findActiveById(user.id)
    if (!entity) throw new Error('seed')
    await users.save(entity.requestEmailChange(pending))
  }
  await tokens.create(
    ValidationToken.create({
      id: tokens.nextId(),
      user: user.id,
      code: hashing().hashCode(CODE),
      purpose: TOKEN_PURPOSE.EMAIL_CHANGE,
    }),
  )

  const useCase = configureServiceTest({
    service: AccountProfileConfirmEmailUseCase,
    mocks: [
      provide(UserRepository, users),
      provide(ValidationTokenRepository, tokens),
      provide(
        DateContract,
        new DateFake(options.at ?? new Date(Date.UTC(2026, 0, 1))),
      ),
    ],
  })
  return { users, tokens, useCase, id: user.id }
}

/**
 * The new address becomes the login only when its own mailbox used the link
 * (`backend.md` §5.7 item 7): single use, bound to the account that asked, and
 * the open sessions end.
 */
describe('profile > confirm-email', () => {
  it('takes the pending e-mail and ends the sessions', async () => {
    const { users, useCase, id } = await world()

    const result = await useCase.execute({ actor: actorOf(id), code: CODE })

    expect(result.isRight()).toBe(true)
    expect((await users.findActiveById(id))?.snapshot()).toMatchObject({
      email: 'nova@example.com',
      pendingEmail: null,
      sessionVersion: 1,
    })
  })

  it('the link works once', async () => {
    const { useCase, id } = await world()

    await useCase.execute({ actor: actorOf(id), code: CODE })
    const again = await useCase.execute({ actor: actorOf(id), code: CODE })

    expect(again.value).toMatchObject({ status: 409 })
  })

  it('a wrong code opens nothing', async () => {
    const { users, useCase, id } = await world()

    const result = await useCase.execute({ actor: actorOf(id), code: 'outro' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'VALIDATION_TOKEN_NOT_FOUND',
    })
    expect((await users.findActiveById(id))?.email).toBe('ana@example.com')
  })

  it("another account's code does not open the link", async () => {
    const { users, useCase } = await world()
    const other = await seedUser(users, { email: 'bia@example.com' })

    const result = await useCase.execute({
      actor: actorOf(other.id),
      code: CODE,
    })

    expect(result.value).toMatchObject({ status: 404 })
  })

  it('an expired link is gone', async () => {
    const { useCase, id } = await world({
      at: new Date(Date.UTC(2026, 0, 1, 1)),
    })

    const result = await useCase.execute({ actor: actorOf(id), code: CODE })

    expect(result.value).toMatchObject({
      status: 410,
      code: 'VALIDATION_TOKEN_EXPIRED',
    })
  })

  it('refuses when the address was taken in the meantime, keeping the link spent-free', async () => {
    const { users, useCase, id } = await world()
    await seedUser(users, { email: 'nova@example.com' })

    const result = await useCase.execute({ actor: actorOf(id), code: CODE })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_EXISTS',
    })
    expect((await users.findActiveById(id))?.email).toBe('ana@example.com')
  })

  it('a link without a pending e-mail (the administration decided it) is not found', async () => {
    const { useCase, id } = await world({ pending: null })

    const result = await useCase.execute({ actor: actorOf(id), code: CODE })

    expect(result.value).toMatchObject({ status: 404 })
  })
})
