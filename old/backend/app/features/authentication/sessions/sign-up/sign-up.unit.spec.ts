import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import AuthenticationSessionSignUpUseCase from '#features/authentication/sessions/sign-up/sign-up.use-case'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { MailQueueContract } from '#services/mail-queue/mail-queue.contract'
import { MailQueueFake } from '#services/mail-queue/mail-queue.fake'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import { provide, useContainer } from '#tests/di-fixtures'
import { seedUser } from '#tests/user-fixtures'

/**
 * The public sign-up answers the same for a new and an existing
 * e-mail (`docs/DECISIONS.md` #14), but only the new account paid the bcrypt
 * hash (cost 12, hundreds of ms), so the response time told them apart.
 */
// The real graph for what the case does not reach (`di-registry`).
beforeAll(async () => {
  await useContainer()
})

describe('sign-up > same cost for an existing e-mail', () => {
  it('hashes the password before answering for an existing account', async () => {
    const hashed: Array<string> = []
    const users = new UserMemoryRepository()
    await seedUser(users, { email: 'ana@example.com' })
    const useCase = configureServiceTest({
      service: AuthenticationSessionSignUpUseCase,
      mocks: [
        provide(UnitOfWork, new MemoryUnitOfWork()),
        provide(PasswordContract, {
          hash: async (plain: string): Promise<string> => {
            hashed.push(plain)
            return 'hash'
          },
        }),
        provide(UserRepository, users),
        provide(MailQueueContract, new MailQueueFake()),
      ],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      name: 'Ana',
      email: 'ana@example.com',
      password: 'S3nha@123A',
    })

    expect(result.isRight()).toBe(true)
    expect(hashed).toEqual(['S3nha@123A'])
    expect(await users.countMatching({ trashed: false, memberIds: null })).toBe(
      1,
    )
  })

  it('creates the account active, on the installation group, with the hash', async () => {
    const users = new UserMemoryRepository()
    const useCase = configureServiceTest({
      service: AuthenticationSessionSignUpUseCase,
      mocks: [
        provide(UnitOfWork, new MemoryUnitOfWork()),
        provide(PasswordContract, {
          hash: async (plain: string): Promise<string> => `hash:${plain}`,
        }),
        provide(UserRepository, users),
        provide(UserGroupService, {
          installationGroupIdFor: async (): Promise<string> =>
            'group-registered',
        }),
        provide(WorkspaceRepository, {
          findActiveDefault: async (): Promise<null> => null,
        }),
        provide(MailQueueContract, new MailQueueFake()),
      ],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      name: 'Ana',
      email: 'ana@example.com',
      password: 'S3nha@123A',
    })

    expect(result.isRight()).toBe(true)
    const account = await users.findActiveByEmail('ana@example.com')
    expect(account?.snapshot()).toMatchObject({
      name: 'Ana',
      password: 'hash:S3nha@123A',
      status: 'ACTIVE',
      group: 'group-registered',
      groups: [],
    })
  })

  it('the membership that fails deletes the account', async () => {
    const users = new UserMemoryRepository()
    const members = new WorkspaceMemberMemoryRepository()
    members.enroll = async (): Promise<never> => {
      throw new Error('enroll failed')
    }
    const useCase = configureServiceTest({
      service: AuthenticationSessionSignUpUseCase,
      mocks: [
        provide(UnitOfWork, new MemoryUnitOfWork()),
        provide(PasswordContract, {
          hash: async (plain: string): Promise<string> => `hash:${plain}`,
        }),
        provide(UserRepository, users),
        provide(WorkspaceMemberRepository, members),
        provide(UserGroupService, {
          installationGroupIdFor: async (): Promise<string> =>
            'group-registered',
          systemGroup: async (): Promise<{ _id: string }> => ({
            _id: 'group-workspace',
          }),
        }),
        provide(WorkspaceRepository, {
          findActiveDefault: async (): Promise<{ id: string }> => ({
            id: 'workspace-default',
          }),
        }),
        provide(MailQueueContract, new MailQueueFake()),
      ],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      name: 'Ana',
      email: 'ana@example.com',
      password: 'S3nha@123A',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'AUTHENTICATION_SESSION_SIGN_UP_ERROR',
    })
    expect(await users.emailTaken('ana@example.com')).toBeNull()
  })
})
