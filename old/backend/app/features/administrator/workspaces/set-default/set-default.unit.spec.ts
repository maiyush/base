import { describe, expect, it } from 'vitest'

import type { Workspace } from '#domain/workspace/workspace.entity'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedTrashedWorkspace, seedWorkspace } from '#tests/workspace-fixtures'

import AdministratorWorkspaceSetDefaultUseCase from './set-default.use-case'

describe('workspaces > set-default', () => {
  it('moves the default mark from the previous workspace to the target', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceSetDefaultUseCase(
      workspaces,
      new MemoryUnitOfWork(),
      new I18nService(),
    )
    const previous = await seedWorkspace(workspaces, {
      slug: 'padrao',
      isDefault: true,
    })
    const target = await seedWorkspace(workspaces)

    const result = await useCase.execute({ locale: 'pt-BR', _id: target.id })

    expect(result.value).toMatchObject({ _id: target.id, isDefault: true })
    expect((await workspaces.findDefault())?.id).toBe(target.id)
    expect((await workspaces.findById(previous.id))?.isDefault).toBe(false)
  })

  it('answers the target as it is when it is the default already', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceSetDefaultUseCase(
      workspaces,
      new MemoryUnitOfWork(),
      new I18nService(),
    )
    const target = await seedWorkspace(workspaces, { isDefault: true })

    const result = await useCase.execute({ locale: 'pt-BR', _id: target.id })

    expect(result.value).toMatchObject({ _id: target.id, isDefault: true })
  })

  it('marks the target when the installation has no default', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceSetDefaultUseCase(
      workspaces,
      new MemoryUnitOfWork(),
      new I18nService(),
    )
    const target = await seedWorkspace(workspaces)

    await useCase.execute({ locale: 'pt-BR', _id: target.id })

    expect((await workspaces.findDefault())?.id).toBe(target.id)
  })

  it('answers 404 for a trashed workspace, keeping the default', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceSetDefaultUseCase(
      workspaces,
      new MemoryUnitOfWork(),
      new I18nService(),
    )
    const previous = await seedWorkspace(workspaces, {
      slug: 'padrao',
      isDefault: true,
    })
    const target = await seedTrashedWorkspace(workspaces)

    const result = await useCase.execute({ locale: 'pt-BR', _id: target.id })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
    })
    expect((await workspaces.findDefault())?.id).toBe(previous.id)
  })

  it('gives the default back to the previous workspace when marking the target throws', async () => {
    const workspaces = new (class extends WorkspaceMemoryRepository {
      public failOn: string | null = null

      override async save(workspace: Workspace): Promise<Workspace | null> {
        if (workspace.id === this.failOn && workspace.isDefault)
          throw new Error('save failed')
        return super.save(workspace)
      }
    })()
    const useCase = new AdministratorWorkspaceSetDefaultUseCase(
      workspaces,
      new MemoryUnitOfWork(),
      new I18nService(),
    )
    const previous = await seedWorkspace(workspaces, {
      slug: 'padrao',
      isDefault: true,
    })
    const target = await seedWorkspace(workspaces)
    workspaces.failOn = target.id

    const result = await useCase.execute({ locale: 'pt-BR', _id: target.id })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_WORKSPACE_SET_DEFAULT_ERROR',
    })
    expect((await workspaces.findDefault())?.id).toBe(previous.id)
  })
})
