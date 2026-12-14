import { describe, expect, it } from 'vitest'

import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  WORKSPACE_NOW,
  seedMember,
  seedTrashedWorkspace,
  seedWorkspace,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceUnarchiveUseCase from './unarchive.use-case'

const BEFORE = new Date('2026-10-01T12:00:00Z')

function setup(
  members: WorkspaceMemberMemoryRepository = new WorkspaceMemberMemoryRepository(),
): {
  readonly workspaces: WorkspaceMemoryRepository
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceUnarchiveUseCase
} {
  const workspaces = new WorkspaceMemoryRepository()
  return {
    workspaces,
    members,
    useCase: new AdministratorWorkspaceUnarchiveUseCase(
      workspaces,
      members,
      new MemoryUnitOfWork(),
      new I18nService(),
    ),
  }
}

describe('workspaces > restore', () => {
  it('brings the workspace back with the memberships its archive carried', async () => {
    const { workspaces, members, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)
    const carried = await seedMember(members, {
      workspace: workspace.id,
      user: 'carried',
      groups: [],
    })
    const removed = await seedMember(members, {
      workspace: workspace.id,
      user: 'removed',
      groups: [],
    })
    // Removed before the archive: restoring is not inviting again.
    removed.remove(BEFORE)
    await members.save(removed)
    await members.archiveAllOf(workspace.id, WORKSPACE_NOW)
    workspace.archive(WORKSPACE_NOW)
    await workspaces.save(workspace)

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({ _id: workspace.id, trashed: false })
    expect(await workspaces.findActiveById(workspace.id)).not.toBeNull()
    expect(
      (await members.findOf(workspace.id, carried.user))?.snapshot().trashed,
    ).toBe(false)
    expect(
      (await members.findOf(workspace.id, removed.user))?.snapshot().trashed,
    ).toBe(true)
  })

  it('answers 409 for a live workspace', async () => {
    const { workspaces, useCase } = setup()
    const workspace = await seedWorkspace(workspaces)

    const result = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_NOT_ARCHIVED',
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

  it('clears the trash mark of a workspace archived earlier', async () => {
    const { workspaces, useCase } = setup()
    const workspace = await seedTrashedWorkspace(workspaces, {}, BEFORE)

    await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect((await workspaces.findById(workspace.id))?.snapshot()).toMatchObject(
      { trashed: false, trashedAt: null },
    )
  })

  it('leaves the workspace in the trash when the membership cascade throws, and a retry restores both', async () => {
    const failing = new (class extends WorkspaceMemberMemoryRepository {
      private failed = false

      override async restoreArchivedOf(
        workspaceId: string,
        since: Date,
      ): Promise<void> {
        if (this.failed) return super.restoreArchivedOf(workspaceId, since)
        this.failed = true
        throw new Error('restoreArchivedOf failed')
      }
    })()
    const { workspaces, members, useCase } = setup(failing)
    const workspace = await seedWorkspace(workspaces)
    const carried = await seedMember(members, {
      workspace: workspace.id,
      user: 'carried',
      groups: [],
    })
    await members.archiveAllOf(workspace.id, WORKSPACE_NOW)
    workspace.archive(WORKSPACE_NOW)
    await workspaces.save(workspace)

    const failed = await useCase.execute({ locale: 'pt-BR', _id: workspace.id })

    expect(failed.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_WORKSPACE_UNARCHIVE_ERROR',
    })
    expect(await workspaces.findActiveById(workspace.id)).toBeNull()

    const retried = await useCase.execute({
      locale: 'pt-BR',
      _id: workspace.id,
    })

    expect(retried.value).toMatchObject({ _id: workspace.id, trashed: false })
    expect(
      (await members.findOf(workspace.id, carried.user))?.snapshot().trashed,
    ).toBe(false)
  })
})
