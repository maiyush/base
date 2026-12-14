import { USER_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { PermissionMemoryRepository } from '#repositories/permission/permission.memory.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserGroupMemoryRepository } from '#repositories/user-group/user-group.memory.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { MailQueueFake } from '#services/mail-queue/mail-queue.fake'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTrashedUser, USER_ACTOR_ID, userMocks } from '#tests/user-fixtures'
import { seedGroup } from '#tests/user-group-fixtures'
import { UserMetadataValidatorFake } from '#tests/user-metadata-validator-fake'

import AdministratorUserCreateUseCase from './create.use-case'

type Body = Parameters<AdministratorUserCreateUseCase['execute']>[0]

type World = {
  readonly privileged?: boolean
  readonly master?: boolean
  readonly members?: WorkspaceMemberRepository
  readonly metadata?: UserMetadataValidatorFake
}

const WORKSPACE = { _id: '0000000000000000000000ee', dataDatabase: 'unit_ws' }

async function setup(world: World = {}): Promise<{
  readonly users: UserMemoryRepository
  readonly groups: UserGroupMemoryRepository
  readonly group: string
  readonly mail: MailQueueFake
  readonly useCase: AdministratorUserCreateUseCase
}> {
  const users = new UserMemoryRepository()
  const groups = new UserGroupMemoryRepository(new PermissionMemoryRepository())
  const group = (await seedGroup(groups)).id
  const mail = new MailQueueFake()
  const useCase = configureServiceTest({
    service: AdministratorUserCreateUseCase,
    mocks: [
      provide(UnitOfWork, new MemoryUnitOfWork()),
      ...userMocks(users, { metadata: world.metadata }),
      provide(UserGroupRepository, groups),
      provide(
        WorkspaceMemberRepository,
        world.members ?? new WorkspaceMemberMemoryRepository(),
      ),
      provide(WorkspaceRepository, {
        findActiveDefault: async (): Promise<null> => null,
      }),
      provide(PasswordContract, {
        hash: async (plain: string): Promise<string> => `hash:${plain}`,
      }),
      provide(MailQueueContract, mail),
      provide(UserGroupService, {
        grantsPrivilege: async (): Promise<boolean> =>
          world.privileged ?? false,
        installationGroupIdFor: async (): Promise<string> => 'group-install',
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (): Promise<boolean> => world.master ?? false,
        grantsBeyondActor: async (): Promise<boolean> => false,
      }),
    ],
  })
  return { users, groups, group, mail, useCase }
}

function body(group: string, overrides: Partial<Body> = {}): Body {
  return {
    name: 'Ana',
    email: 'ana@example.com',
    password: 'S3nha@123A',
    group,
    actor: actorOf(USER_ACTOR_ID),
    ...overrides,
  }
}

describe('users > create', () => {
  it('creates the active account with the hash, answering it without', async () => {
    const { users, group, mail, useCase } = await setup()

    const result = await useCase.execute(body(group))

    expect(result.isRight()).toBe(true)
    expect(result.value).not.toHaveProperty('password')
    const account = await users.findActiveByEmail('ana@example.com')
    expect(account?.snapshot()).toMatchObject({
      name: 'Ana',
      password: 'hash:S3nha@123A',
      status: USER_STATUS.ACTIVE,
      group,
      groups: [],
    })
    expect(mail.enqueued.flatMap((job) => job.to)).toEqual(['ana@example.com'])
  })

  it('answers 409 for an e-mail held by an account in the trash', async () => {
    const { users, group, useCase } = await setup()
    await seedTrashedUser(users, { email: 'ana@example.com' })

    const result = await useCase.execute(body(group))

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_EXISTS',
      message: 'Usuário já existe, na lixeira',
    })
  })

  it('answers 404 for a group that is not there', async () => {
    const { useCase } = await setup()

    const result = await useCase.execute(body('000000000000000000000099'))

    expect(result.value).toMatchObject({ status: 404, code: 'GROUP_NOT_FOUND' })
  })

  it('only a MASTER assigns a privileged group', async () => {
    const { users, group, useCase } = await setup({ privileged: true })

    const result = await useCase.execute(body(group))

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_ASSIGN_PRIVILEGED_GROUP',
    })
    expect(await users.findActiveByEmail('ana@example.com')).toBeNull()
  })

  // The account going away with the membership is the transaction's
  // rollback, proven by the e2e spec.
  it('answers 500 when the membership is not written, and deletes the account', async () => {
    const failing = new WorkspaceMemberMemoryRepository()
    failing.enroll = async (): Promise<never> => {
      throw new Error('membership write failed')
    }
    const { users, groups, useCase } = await setup({ members: failing })

    const result = await TenantScope.runWithWorkspaceScope(
      WORKSPACE,
      async () => {
        // The picker of a workspace offers the groups of that workspace.
        const local = await seedGroup(groups)
        return useCase.execute(body(local.id))
      },
    )

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_USER_CREATE_ERROR',
    })
    expect(await users.emailTaken('ana@example.com')).toBeNull()
  })

  it('asks the metadata of a new account for every required field, with the body or without it', async () => {
    const metadata = new UserMetadataValidatorFake({
      values: { dados: { cpf: '52998224725' } },
    })
    const { users, group, useCase } = await setup({ metadata })

    const result = await useCase.execute(
      body(group, { metadata: { dados: { cpf: '529.982.247-25' } } }),
    )

    expect(result.isRight()).toBe(true)
    expect(metadata.asked).toEqual([
      expect.objectContaining({
        mode: 'create',
        current: {},
        payload: { dados: { cpf: '529.982.247-25' } },
      }),
    ])
    expect(
      (await users.findActiveByEmail('ana@example.com'))?.snapshot().metadata,
    ).toEqual({ dados: { cpf: '52998224725' } })
  })

  it('answers 422 with the field messages and creates nothing', async () => {
    const metadata = new UserMetadataValidatorFake({
      errors: { 'metadata.dados.cpf': 'Este campo é obrigatório' },
    })
    const { users, group, mail, useCase } = await setup({ metadata })

    const result = await useCase.execute(body(group))

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { 'metadata.dados.cpf': 'Este campo é obrigatório' },
    })
    expect(await users.findActiveByEmail('ana@example.com')).toBeNull()
    expect(mail.enqueued).toEqual([])
  })
})
