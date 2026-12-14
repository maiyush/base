import { describe, expect, it } from 'vitest'

import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import {
  WORKSPACE_NOW,
  seedMember,
  seedTrashedWorkspace,
  seedWorkspace,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceArchiveUseCase from './archive.use-case'

function setup(
  members: WorkspaceMemberMemoryRepository = new WorkspaceMemberMemoryRepository(),
): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceArchiveUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  const useCase = new AdministratorWorkspaceArchiveUseCase(
    workspaces,
    members,
    new DateFake(WORKSPACE_NOW),
    new MemoryUnitOfWork(),
    new I18nService(),
  )
  return { workspaces, members, useCase }
}

describe('workspaces > delete', () => {
  it('archives the workspace and its memberships at the same instant', async () => {
    const { workspaces, members, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-1',
      groups: ['g'],
    })

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.isRight()).toBe(true)
    expect((await workspaces.findById(workspace.id))?.snapshot()).toMatchObject(
      { trashed: true, trashedAt: WORKSPACE_NOW },
    )
    expect(
      (await members.findOf(workspace.id, 'user-1'))?.snapshot(),
    ).toMatchObject({ trashed: true, trashedAt: WORKSPACE_NOW })
  })

  it('takes the workspace and its memberships out of the trash when the cascade throws', async () => {
    const { workspaces, members, useCase } = setup(
      new (class extends WorkspaceMemberMemoryRepository {
        override async archiveAllOf(
          workspaceId: string,
          at: Date,
        ): Promise<void> {
          // Half the cascade lands before the failure; the undo brings it back.
          await super.archiveAllOf(workspaceId, at)
          throw new Error('cascade failed')
        }
      })(),
    )
    const workspace = await seedWorkspace(workspaces)
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-1',
      groups: ['g'],
    })

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_WORKSPACE_ARCHIVE_ERROR',
    })
    expect((await workspaces.findById(workspace.id))?.snapshot()).toMatchObject(
      { trashed: false, trashedAt: null },
    )
    expect(
      (await members.findOf(workspace.id, 'user-1'))?.snapshot(),
    ).toMatchObject({ trashed: false, trashedAt: null })
  })

  it('leaves the memberships of other workspaces alone', async () => {
    const { workspaces, members, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)
    const other = await seedWorkspace(workspaces, { slug: 'outro' })
    await seedMember(members, {
      workspace: other.id,
      user: 'user-1',
      groups: [],
    })

    await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(await members.isActiveMember('user-1', other.id)).toBe(true)
  })

  it('answers 409 for the default workspace, untouched', async () => {
    const { workspaces, useCase } = setup()
    const workspace = await seedWorkspace(workspaces, { isDefault: true })

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_IS_DEFAULT',
    })
    expect(await workspaces.findActiveById(workspace.id)).not.toBeNull()
  })

  it('answers 409 for a workspace already in the trash', async () => {
    const { workspaces, useCase } = setup()
    const workspace = await seedTrashedWorkspace(workspaces)

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_ALREADY_ARCHIVED',
    })
  })

  it('answers 404 for a workspace that does not exist', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_NOT_FOUND',
    })
  })
})
