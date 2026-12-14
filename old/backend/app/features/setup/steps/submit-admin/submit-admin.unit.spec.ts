import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { PasswordContract } from '#services/password/password.contract'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'
import { seedInstance } from '#tests/setting-fixtures'
import { seedUser } from '#tests/user-fixtures'

import SetupStepSubmitAdminUseCase from './submit-admin.use-case'

type World = {
  readonly masterExists?: boolean
  readonly emailTaken?: boolean
}

async function setup(
  world: World = {},
  users: UserMemoryRepository = new UserMemoryRepository(),
): Promise<{
  readonly settings: SettingMemoryRepository
  readonly users: UserMemoryRepository
  readonly useCase: SetupStepSubmitAdminUseCase
}> {
  const settings = new SettingMemoryRepository()
  if (world.emailTaken) await seedUser(users, { email: 'admin@lowcodejs.test' })
  const useCase = configureServiceTest({
    service: SetupStepSubmitAdminUseCase,
    mocks: [
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(SettingRepository, settings),
      provide(PasswordContract, {
        hash: async (plain: string): Promise<string> => `hash:${plain}`,
      }),
      provide(UserGroupService, {
        systemGroup: async (): Promise<{ _id: string }> => ({ _id: 'master' }),
      }),
      provide(UserGroupAuthorityService, {
        hasInstallationMaster: async (): Promise<boolean> =>
          Boolean(world.masterExists),
      }),
      provide(UserRepository, users),
    ],
  })
  return { settings, users, useCase }
}

/** The live accounts the spec's repository holds. */
async function accounts(users: UserMemoryRepository): Promise<number> {
  return users.countMatching({ trashed: false, memberIds: null })
}

const BODY = {
  name: 'Admin',
  email: 'admin@lowcodejs.test',
  password: 'Senha!Forte123',
}

describe('setup > submit-admin', () => {
  it('creates the MASTER and moves the wizard to `name`', async () => {
    const { settings, users, useCase } = await setup()

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      completed: false,
      currentStep: 'name',
      hasAdmin: true,
      user: { email: 'admin@lowcodejs.test' },
    })
    expect(await accounts(users)).toBe(1)
    expect((await settings.findInstanceState())?.setupStep).toBe('name')
  })

  it('answers 409 once the setup is over, creating nobody', async () => {
    const { settings, users, useCase } = await setup()
    await seedInstance(settings, { SETUP_COMPLETED: true })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'SETUP_ALREADY_COMPLETED',
    })
    expect(await accounts(users)).toBe(0)
  })

  it('answers 412 with the expected step when the wizard is past `admin`', async () => {
    const { settings, useCase } = await setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'storage' })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
  })

  it('of two simultaneous submissions only one creates the MASTER', async () => {
    const { users, useCase } = await setup()

    const results = await Promise.all([
      useCase.execute({ ...BODY, locale: 'pt-BR' }),
      useCase.execute({ ...BODY, locale: 'pt-BR' }),
    ])

    expect(results.map((result) => result.isRight())).toEqual([true, false])
    expect(results[1]?.value).toMatchObject({
      status: 409,
      code: 'SETUP_ADMIN_IN_PROGRESS',
    })
    expect(await accounts(users)).toBe(1)
  })

  it('refuses a second MASTER, creating nobody, and gives the step back', async () => {
    const { settings, users, useCase } = await setup({ masterExists: true })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'MASTER_ALREADY_EXISTS',
    })
    expect(await accounts(users)).toBe(0)
    expect((await settings.findInstanceState())?.setupStep).toBe('admin')
  })

  it('gives the step back when the MASTER insert throws', async () => {
    const { settings, users, useCase } = await setup(
      {},
      new (class extends UserMemoryRepository {
        override async create(): Promise<void> {
          throw new Error('insert failed')
        }
      })(),
    )

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'SETUP_STEP_SUBMIT_ADMIN_ERROR',
    })
    expect(await accounts(users)).toBe(0)
    expect((await settings.findInstanceState())?.setupStep).toBe('admin')
  })

  it('answers 409 for an e-mail of a live account, creating nobody', async () => {
    const { users, useCase } = await setup({ emailTaken: true })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'USER_ALREADY_EXISTS',
    })
    expect(await accounts(users)).toBe(1)
  })

  it('creates the MASTER on the installation MASTER group, with the hash', async () => {
    const { users, useCase } = await setup()

    await useCase.execute({ ...BODY, locale: 'pt-BR' })

    const master = await users.findActiveByEmail(BODY.email)
    expect(master?.snapshot()).toMatchObject({
      name: 'Admin',
      password: 'hash:Senha!Forte123',
      group: 'master',
      status: 'ACTIVE',
    })
  })
})
