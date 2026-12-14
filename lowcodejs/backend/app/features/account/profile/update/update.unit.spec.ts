import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { ValidationTokenMemoryRepository } from '#repositories/validation-token/validation-token.memory.repository'
import { ValidationTokenRepository } from '#repositories/validation-token/validation-token.repository'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { MailQueueFake } from '#services/mail-queue/mail-queue.fake'
import { PasswordContract } from '#services/password/password.contract'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTrashedUser, seedUser } from '#tests/user-fixtures'
import {
  metadataMocks,
  UserMetadataValidatorFake,
} from '#tests/user-metadata-validator-fake'

import AccountProfileUpdateUseCase from './update.use-case'

type Payload = Parameters<AccountProfileUpdateUseCase['execute']>[0]

function setup(
  users: UserMemoryRepository,
  metadata: UserMetadataValidatorFake = new UserMetadataValidatorFake(),
  mails: MailQueueFake = new MailQueueFake(),
  tokens: ValidationTokenMemoryRepository = new ValidationTokenMemoryRepository(),
): AccountProfileUpdateUseCase {
  return configureServiceTest({
    service: AccountProfileUpdateUseCase,
    mocks: [
      ...metadataMocks(metadata),
      provide(UserRepository, users),
      provide(MailQueueContract, mails),
      provide(ValidationTokenRepository, tokens),
      provide(PasswordContract, {
        hash: async (plain: string): Promise<string> => `hash:${plain}`,
        compare: async (plain: string, hash: string): Promise<boolean> =>
          hash === `hash:${plain}`,
      }),
    ],
  })
}

async function accountOf(users: UserMemoryRepository): Promise<string> {
  const user = await seedUser(users, {
    name: 'Ana',
    email: 'ana@example.com',
    password: 'hash:Atual@123',
  })
  return user.id
}

function payload(id: string, overrides: Partial<Payload> = {}): Payload {
  return {
    actor: actorOf(id),
    name: 'Ana',
    email: 'ana@example.com',
    allowPasswordChange: false,
    ...overrides,
  }
}

describe('profile > update', () => {
  it('edits name, preference and language, keeping the sessions', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)

    const result = await setup(users).execute(
      payload(id, {
        name: 'Ana Maria',
        notificationsEnabled: false,
        locale: 'en',
      }),
    )

    expect(result.value).toMatchObject({
      _id: id,
      name: 'Ana Maria',
      locale: 'en',
    })
    expect(result.value).not.toHaveProperty('password')
    expect((await users.findActiveById(id))?.snapshot()).toMatchObject({
      name: 'Ana Maria',
      notificationsEnabled: false,
      locale: 'en',
      sessionVersion: 0,
    })
  })

  it('a new e-mail asks the current password and only waits for the confirmation', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const mails = new MailQueueFake()

    const missing = await setup(users).execute(
      payload(id, { email: 'nova@example.com' }),
    )
    const wrong = await setup(users).execute(
      payload(id, { email: 'nova@example.com', currentPassword: 'errada' }),
    )
    const done = await setup(users, undefined, mails).execute(
      payload(id, { email: 'nova@example.com', currentPassword: 'Atual@123' }),
    )

    expect(missing.value).toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(wrong.value).toMatchObject({ code: 'INVALID_CREDENTIALS' })
    expect(done.isRight()).toBe(true)
    // The login did not move: the new address is not proven yet (`backend.md`
    // §5.7 item 7), and the open sessions stay.
    expect(done.value).toMatchObject({ email: 'ana@example.com' })
    expect((await users.findActiveById(id))?.snapshot()).toMatchObject({
      email: 'ana@example.com',
      pendingEmail: 'nova@example.com',
      sessionVersion: 0,
    })
  })

  it('a new e-mail sends the link to the new address and a notice to the old one', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const mails = new MailQueueFake()

    await setup(users, undefined, mails).execute(
      payload(id, { email: 'nova@example.com', currentPassword: 'Atual@123' }),
    )

    const sent = [...mails.enqueued, ...mails.accountEmails]
    const confirm = sent.find((mail) => mail.to.includes('nova@example.com'))
    const notice = sent.find((mail) => mail.to.includes('ana@example.com'))
    expect(confirm).toMatchObject({
      template: 'email-change',
      data: { recipientType: 'new' },
    })
    expect(JSON.stringify(confirm?.data)).toMatch(/profile\?confirm-email=/)
    expect(notice).toMatchObject({
      template: 'email-change',
      data: { recipientType: 'old' },
    })
    // The notice carries no link: whoever reads the old mailbox cannot confirm.
    expect(JSON.stringify(notice?.data)).not.toMatch(/confirm-email/)
  })

  it('asking again retires the previous link', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const mails = new MailQueueFake()
    const tokens = new ValidationTokenMemoryRepository()
    const form = { currentPassword: 'Atual@123' }

    await setup(users, undefined, mails, tokens).execute(
      payload(id, { email: 'um@example.com', ...form }),
    )
    await setup(users, undefined, mails, tokens).execute(
      payload(id, { email: 'dois@example.com', ...form }),
    )

    expect((await users.findActiveById(id))?.pendingEmail).toBe(
      'dois@example.com',
    )
    expect(tokens.requestedCount(id, 'EMAIL_CHANGE')).toBe(1)
  })

  it('a new password applies now and ends the sessions once, the e-mail still waits', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)

    await setup(users).execute(
      payload(id, {
        email: 'nova@example.com',
        allowPasswordChange: true,
        currentPassword: 'Atual@123',
        newPassword: 'N0va@Senha1',
      }),
    )

    expect((await users.findActiveById(id))?.snapshot()).toMatchObject({
      email: 'ana@example.com',
      pendingEmail: 'nova@example.com',
      password: 'hash:N0va@Senha1',
      sessionVersion: 1,
    })
  })

  it("answers 409 for another account's e-mail, even in the trash", async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    await seedTrashedUser(users, { email: 'bia@example.com' })

    const result = await setup(users).execute(
      payload(id, { email: 'bia@example.com', currentPassword: 'Atual@123' }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_EXISTS',
    })
    expect((await users.findActiveById(id))?.email).toBe('ana@example.com')
  })

  it('answers 404 for an account that is not live', async () => {
    const users = new UserMemoryRepository()

    const result = await setup(users).execute(
      payload('000000000000000000000099'),
    )

    expect(result.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  it('writes the metadata the validator accepts, asking only the selfEdit fields', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const metadata = new UserMetadataValidatorFake({
      values: { dados: { telefone: '11912345678' } },
    })

    const result = await setup(users, metadata).execute(
      payload(id, { metadata: { dados: { telefone: '(11) 91234-5678' } } }),
    )

    expect(result.isRight()).toBe(true)
    expect(metadata.asked).toEqual([
      expect.objectContaining({
        mode: 'update',
        selfEdit: true,
        current: {},
        payload: { dados: { telefone: '(11) 91234-5678' } },
      }),
    ])
    expect((await users.findActiveById(id))?.snapshot().metadata).toEqual({
      dados: { telefone: '11912345678' },
    })
  })

  it('answers 422 with the field messages and writes nothing', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const metadata = new UserMetadataValidatorFake({
      errors: { 'metadata.dados.telefone': 'Formato de telefone inválido' },
    })

    const result = await setup(users, metadata).execute(
      payload(id, {
        name: 'Outro nome',
        metadata: { dados: { telefone: 'x' } },
      }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { 'metadata.dados.telefone': 'Formato de telefone inválido' },
    })
    expect((await users.findActiveById(id))?.snapshot()).toMatchObject({
      name: 'Ana',
      metadata: {},
    })
  })

  it('does not ask the validator when the body has no metadata', async () => {
    const users = new UserMemoryRepository()
    const id = await accountOf(users)
    const metadata = new UserMetadataValidatorFake()

    await setup(users, metadata).execute(payload(id))

    expect(metadata.asked).toEqual([])
  })
})
