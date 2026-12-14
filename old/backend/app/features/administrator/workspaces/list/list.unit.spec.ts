import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  seedMember,
  seedTrashedWorkspace,
  seedWorkspace,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceListUseCase from './list.use-case'

function setup(): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceListUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository()
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceListUseCase,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceMemberRepository, members),
      provide(UserRepository, {
        findActiveView: async (id: string): Promise<{ _id: string } | null> => {
          if (id === 'ghost') return null
          return { _id: id }
        },
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (user: { _id: string }): Promise<boolean> =>
          user._id === 'master',
      }),
    ],
  })
  return { workspaces, members, useCase }
}

type Result = Awaited<ReturnType<AdministratorWorkspaceListUseCase['execute']>>

function names(result: Result): string[] {
  if (result.isLeft()) throw new Error(result.value.code)
  return result.value.data.map((workspace) => workspace.name)
}

describe('workspaces > list', () => {
  it('lists only the live workspaces the account is a member of, by name', async () => {
    const { workspaces, members, useCase } = setup()
    const zeta = await seedWorkspace(workspaces, { name: 'Zeta', slug: 'z' })
    const alfa = await seedWorkspace(workspaces, { name: 'Alfa', slug: 'a' })
    await seedWorkspace(workspaces, { name: 'Outro', slug: 'o' })
    const archived = await seedTrashedWorkspace(workspaces, {
      name: 'Arquivado',
      slug: 'x',
    })
    for (const workspace of [zeta, alfa, archived])
      await seedMember(members, {
        workspace: workspace.id,
        user: 'user-1',
        groups: [],
      })

    const result = await useCase.execute({ actor: actorOf('user-1') })

    expect(names(result)).toEqual(['Alfa', 'Zeta'])
  })

  it('lists every workspace to the MASTER, and the trash on request', async () => {
    const { workspaces, useCase } = setup()
    await seedWorkspace(workspaces, { name: 'Beta', slug: 'b' })
    await seedTrashedWorkspace(workspaces, { name: 'Arquivado', slug: 'x' })

    const live = await useCase.execute({ actor: actorOf('master') })
    const trash = await useCase.execute({
      actor: actorOf('master'),
      trashed: true,
    })

    expect(names(live)).toEqual(['Beta'])
    expect(names(trash)).toEqual(['Arquivado'])
  })

  it('keeps the data database and the storage prefix out of the listing', async () => {
    const { workspaces, members, useCase } = setup()
    const alfa = await seedWorkspace(workspaces, { name: 'Alfa', slug: 'a' })
    await seedMember(members, {
      workspace: alfa.id,
      user: 'user-1',
      groups: [],
    })

    for (const actorId of ['user-1', 'master']) {
      const result = await useCase.execute({ actor: actorOf(actorId) })
      if (result.isLeft()) throw new Error(result.value.code)

      expect(result.value.data).toHaveLength(1)
      expect(result.value.data[0]).toMatchObject({ name: 'Alfa', slug: 'a' })
      expect(result.value.data[0]).not.toHaveProperty('dataDatabase')
      expect(result.value.data[0]).not.toHaveProperty('storagePrefix')
    }
  })

  it('answers 404 for an account that does not exist', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({ actor: actorOf('ghost') })

    expect(result.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })
})
