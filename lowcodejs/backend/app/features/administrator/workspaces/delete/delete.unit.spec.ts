import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Workspace } from '#domain/workspace/workspace.entity'
import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { StorageContract } from '#services/storage/storage.contract'
import TableLifecycleService from '#services/table-lifecycle/table-lifecycle.service'
import { Env } from '#start/env'
import { provide } from '#tests/di-fixtures'
import {
  WORKSPACE_NOW,
  seedMember,
  seedTrashedWorkspace,
  seedWorkspace,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceDeleteUseCase from './delete.use-case'

/** What the outside world saw: dropped databases and deleted binaries. */
type Effects = {
  dropped: Array<string | null>
  deletedFiles: string[]
}

function setup(workspaces = new WorkspaceMemoryRepository()): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly settings: SettingMemoryRepository
  readonly effects: Effects
  readonly useCase: AdministratorWorkspaceDeleteUseCase
} {
  const members = new WorkspaceMemberMemoryRepository()
  const settings = new SettingMemoryRepository()
  const effects: Effects = { dropped: [], deletedFiles: [] }
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceDeleteUseCase,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceMemberRepository, members),
      provide(SettingRepository, settings),
      provide(StorageRepository, {
        listOfWorkspace: async (): Promise<object[]> => [
          { filename: 'logo.png', location: 'local' },
        ],
      }),
      provide(StorageContract, {
        forDriver: (): object => ({
          delete: async (filename: string): Promise<void> => {
            effects.deletedFiles.push(filename)
          },
        }),
      }),
      provide(TableLifecycleService, {
        dropAll: async (): Promise<void> => {
          effects.dropped.push(TenantScope.currentDataDatabase())
        },
      }),
    ],
  })
  return { workspaces, members, settings, effects, useCase }
}

describe('workspaces > permanent-delete', () => {
  it('purges a trashed workspace: binaries, data, settings, memberships, itself', async () => {
    const { workspaces, members, settings, effects, useCase } = setup()
    const workspace = await seedTrashedWorkspace(workspaces)
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-1',
      groups: [],
    })
    await settings.updateFor(workspace.id, { SYSTEM_NAME: 'Cliente A' })

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.isRight()).toBe(true)
    expect(effects.deletedFiles).toEqual(['logo.png'])
    expect(effects.dropped).toEqual([workspace.dataDatabase])
    expect(workspaces.purged).toEqual([workspace.id])
    expect(await settings.findForWorkspace(workspace.id)).toBeNull()
    expect(await members.findOf(workspace.id, 'user-1')).toBeNull()
    expect(await workspaces.findById(workspace.id)).toBeNull()
  })

  it('answers 409 for a live workspace, deleting nothing', async () => {
    const { workspaces, effects, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_NOT_ARCHIVED',
    })
    expect(effects.dropped).toEqual([])
    expect(await workspaces.findById(workspace.id)).not.toBeNull()
  })

  it('answers 409 for a trashed workspace on the installation database', async () => {
    const workspaces = new WorkspaceMemoryRepository([
      Workspace.restore({
        ...Workspace.create({
          id: '0000000000000000000000aa',
          name: 'Padrão',
          slug: 'padrao',
          description: null,
          owner: 'owner-1',
          isDefault: true,
          installationDatabase: Env.DB_DATA_DATABASE,
        }).snapshot(),
        isDefault: false,
        trashed: true,
        trashedAt: WORKSPACE_NOW,
      }).snapshot(),
    ])
    const { effects, useCase } = setup(workspaces)

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: '0000000000000000000000aa',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_IS_DEFAULT',
    })
    expect(effects.dropped).toEqual([])
    expect(await workspaces.findById('0000000000000000000000aa')).not.toBeNull()
  })

  it('answers 404 for a missing workspace', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: '0000000000000000000000ff',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
    })
  })
})
