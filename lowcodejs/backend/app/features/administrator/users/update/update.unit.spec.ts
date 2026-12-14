import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { UserWorld } from '#tests/user-fixtures'
import {
  seedTrashedUser,
  seedUser,
  USER_ACTOR_ID,
  userMocks,
} from '#tests/user-fixtures'
import { UserMetadataValidatorFake } from '#tests/user-metadata-validator-fake'

import AdministratorUserUpdateUseCase from './update.use-case'

type Body = Parameters<AdministratorUserUpdateUseCase['execute']>[0]

/** An e-mail the action queued: to whom, and as which recipient. */
type Queued = { readonly to: string; readonly recipientType: string }

/** The language part of a queued e-mail: subject, changes and locale. */
type Mail = {
  readonly subject: string
  readonly locale: string
  readonly changes: ReadonlyArray<string>
}

function setup(world: UserWorld = {}): {
  readonly users: UserMemoryRepository
  readonly queued: Queued[]
  readonly mails: Mail[]
  readonly useCase: AdministratorUserUpdateUseCase
} {
  const users = new UserMemoryRepository()
  const queued: Queued[] = []
  const mails: Mail[] = []
  const useCase = configureServiceTest({
    service: AdministratorUserUpdateUseCase,
    mocks: [
      ...userMocks(users, world),
      provide(
        UserGroupRepository,
        new UserGroupMemoryRepository(new PermissionMemoryRepository()),
      ),
      provide(WorkspaceMemberRepository, new WorkspaceMemberMemoryRepository()),
      provide(PasswordContract, {
        hash: async (plain: string): Promise<string> => `hash:${plain}`,
      }),
      provide(MailQueueContract, {
        enqueue: async (input: {
          to: string[]
          subject: string
          locale: string
          data: { recipientType: string; changes: string[] }
        }): Promise<void> => {
          for (const to of input.to)
            queued.push({ to, recipientType: input.data.recipientType })
          mails.push({
            subject: input.subject,
            locale: input.locale,
            changes: input.data.changes,
          })
        },
      }),
      provide(UserGroupService, {
        grantsPrivilege: async (): Promise<boolean> => false,
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (): Promise<boolean> => false,
        grantsBeyondActor: async (): Promise<boolean> => false,
      }),
    ],
  })
  return { users, queued, mails, useCase }
}

function body(_id: string, overrides: Partial<Body> = {}): Body {
  return { _id, actor: actorOf(USER_ACTOR_ID), ...overrides }
}

describe('users > update', () => {
  // `i18n.md` §3: the notice speaks the language of the account, not the admin's.
  it('writes the account notice in the language of the account', async () => {
    const { users, mails, useCase } = setup()
    const user = await seedUser(users, { locale: 'en' })

    await useCase.execute(body(user.id, { password: 'N0va@Senha1' }))

    expect(mails).toEqual([
      {
        subject: 'Your LowCodeJS account was updated',
        locale: 'en',
        changes: ['Password changed'],
      },
    ])
  })

  it('writes the patch and the new hash in one write, ending the sessions', async () => {
    const { users, queued, useCase } = setup()
    const user = await seedUser(users, { email: 'ana@example.com' })

    const result = await useCase.execute(
      body(user.id, { name: 'Ana Maria', password: 'N0va@Senha1' }),
    )

    expect(result.isRight()).toBe(true)
    expect(result.value).not.toHaveProperty('password')
    expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
      name: 'Ana Maria',
      password: 'hash:N0va@Senha1',
      sessionVersion: 1,
    })
    expect(queued).toEqual([
      { to: 'ana@example.com', recipientType: 'current' },
    ])
  })

  it('a name change alone keeps the sessions and sends nothing', async () => {
    const { users, queued, useCase } = setup()
    const user = await seedUser(users)

    await useCase.execute(body(user.id, { name: 'Ana Maria' }))

    expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
      name: 'Ana Maria',
      sessionVersion: 0,
    })
    expect(queued).toEqual([])
  })

  it('disabling another account ends its sessions', async () => {
    const { users, useCase } = setup()
    const user = await seedUser(users)

    await useCase.execute(body(user.id, { status: USER_STATUS.INACTIVE }))

    expect((await users.findActiveById(user.id))?.snapshot()).toMatchObject({
      status: USER_STATUS.INACTIVE,
      sessionVersion: 1,
    })
  })

  it('refuses disabling the own account', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(
      body(USER_ACTOR_ID, { status: USER_STATUS.INACTIVE }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'CANNOT_DEACTIVATE_SELF',
    })
  })

  it('a new e-mail warns the old address and welcomes the new one', async () => {
    const { users, queued, useCase } = setup()
    const user = await seedUser(users, { email: 'ana@example.com' })

    await useCase.execute(body(user.id, { email: 'nova@example.com' }))

    expect((await users.findActiveById(user.id))?.email).toBe(
      'nova@example.com',
    )
    expect(queued).toEqual([
      { to: 'ana@example.com', recipientType: 'old' },
      { to: 'nova@example.com', recipientType: 'new' },
    ])
  })

  it('answers 409 for an e-mail held by an account in the trash', async () => {
    const { users, useCase } = setup()
    const user = await seedUser(users, { email: 'ana@example.com' })
    await seedTrashedUser(users, { email: 'bia@example.com' })

    const result = await useCase.execute(
      body(user.id, { email: 'bia@example.com' }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_EXISTS',
    })
    expect((await users.findActiveById(user.id))?.email).toBe('ana@example.com')
  })

  it('refuses a protected account and answers 404 for a trashed one', async () => {
    const users = new UserMemoryRepository()
    const protectedOne = await seedUser(users)
    const trashed = await seedTrashedUser(users)
    const local = configureServiceTest({
      service: AdministratorUserUpdateUseCase,
      mocks: [
        ...userMocks(users, { protectedIds: [protectedOne.id] }),
        provide(UserGroupRepository, {}),
        provide(WorkspaceMemberRepository, {}),
        provide(PasswordContract, {}),
        provide(MailQueueContract, {}),
        provide(UserGroupService, {}),
        provide(UserGroupAuthorityService, {}),
      ],
    })

    const refused = await local.execute(
      body(protectedOne.id, { name: 'Outro' }),
    )
    const gone = await local.execute(body(trashed.id, { name: 'Outro' }))

    expect(refused.value).toMatchObject({
      status: 403,
      code: 'CANNOT_UPDATE_PRIVILEGED_USER',
    })
    expect(gone.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
    expect((await users.findActiveById(protectedOne.id))?.name).toBe('Ana')
  })

  it('merges the metadata the validator accepts over the stored values', async () => {
    const metadata = new UserMetadataValidatorFake({
      values: { dados: { cpf: '529.982.247-25', departamento: 'RH' } },
    })
    const { users, useCase } = setup({ metadata })
    const user = await seedUser(users, {
      metadata: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
    })

    const result = await useCase.execute(
      body(user.id, { metadata: { dados: { departamento: 'RH' } } }),
    )

    expect(result.isRight()).toBe(true)
    expect(metadata.asked).toEqual([
      expect.objectContaining({
        mode: 'update',
        current: { dados: { cpf: '529.982.247-25', departamento: 'TI' } },
        payload: { dados: { departamento: 'RH' } },
      }),
    ])
    const stored = (await users.findActiveById(user.id))?.snapshot()
    expect(stored?.metadata).toEqual({
      dados: { cpf: '529.982.247-25', departamento: 'RH' },
    })
    expect(stored?.sessionVersion).toBe(0)
  })

  it('answers 422 and writes nothing when the metadata is refused', async () => {
    const metadata = new UserMetadataValidatorFake({
      errors: { 'metadata.dados.cpf': 'CPF inválido' },
    })
    const { users, useCase } = setup({ metadata })
    const user = await seedUser(users)

    const result = await useCase.execute(
      body(user.id, {
        name: 'Outro nome',
        metadata: { dados: { cpf: '111' } },
      }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { 'metadata.dados.cpf': 'CPF inválido' },
    })
    expect((await users.findActiveById(user.id))?.snapshot().name).toBe('Ana')
  })

  it('does not ask the validator when the body has no metadata', async () => {
    const metadata = new UserMetadataValidatorFake()
    const { users, useCase } = setup({ metadata })
    const user = await seedUser(users)

    await useCase.execute(body(user.id, { name: 'Ana Maria' }))

    expect(metadata.asked).toEqual([])
  })
})
