import { describe, expect, it } from 'vitest'

import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedTrashedWorkspace, seedWorkspace } from '#tests/workspace-fixtures'

import AdministratorWorkspaceUpdateUseCase from './update.use-case'

describe('workspaces > update', () => {
  it('renames the workspace and keeps where its data lives', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceUpdateUseCase(
      workspaces,
      new I18nService(),
    )
    const workspace = await seedWorkspace(workspaces)

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: workspace.id,
      name: 'Cliente Renomeado',
      description: 'Nova descrição',
    })

    expect(result.value).toMatchObject({
      name: 'Cliente Renomeado',
      description: 'Nova descrição',
      slug: 'cliente-a',
    })
    expect((await workspaces.findById(workspace.id))?.snapshot()).toMatchObject(
      {
        name: 'Cliente Renomeado',
        slug: 'cliente-a',
        dataDatabase: workspace.dataDatabase,
      },
    )
  })

  it('leaves what the patch does not name', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceUpdateUseCase(
      workspaces,
      new I18nService(),
    )
    const workspace = await seedWorkspace(workspaces, { description: 'antes' })

    await useCase.execute({ locale: 'pt-BR', _id: workspace.id, name: 'Outro' })

    expect(
      (await workspaces.findById(workspace.id))?.snapshot().description,
    ).toBe('antes')
  })

  it('answers 404 for a trashed workspace, untouched', async () => {
    const workspaces = new WorkspaceMemoryRepository()
    const useCase = new AdministratorWorkspaceUpdateUseCase(
      workspaces,
      new I18nService(),
    )
    const workspace = await seedTrashedWorkspace(workspaces)

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: workspace.id,
      name: 'X',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
    })
    expect((await workspaces.findById(workspace.id))?.snapshot().name).toBe(
      'Cliente A',
    )
  })
})
