import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Workspace } from '#domain/workspace/workspace.entity'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide } from '#tests/di-fixtures'
import {
  WORKSPACE_NOW,
  seedMember,
  seedWorkspace,
  workspaceServiceFor,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceMemberRemoveUseCase from './remove.use-case'

const ADMIN = 'admin-group'

async function setup(): Promise<{
  readonly workspace: Workspace
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceMemberRemoveUseCase
}> {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository()
  const workspace = await seedWorkspace(workspaces)
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceMemberRemoveUseCase,
    mocks: [
      provide(WorkspaceMemberRepository, members),
      provide(DateContract, new DateFake(WORKSPACE_NOW)),
      provide(
        WorkspaceService,
        workspaceServiceFor(workspaces, members, {
          capabilities: { [ADMIN]: [AREA_CAPABILITY.MANAGE_WORKSPACE] },
        }),
      ),
    ],
  })
  return { workspace, members, useCase }
}

describe('members > remove', () => {
  it('sends the membership to the trash at the clock instant', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'admin-1',
      groups: [ADMIN],
    })
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      workspaceId: workspace.id,
      userId: 'user-2',
    })

    expect(result.isRight()).toBe(true)
    expect(
      (await members.findOf(workspace.id, 'user-2'))?.snapshot(),
    ).toMatchObject({ trashed: true, trashedAt: WORKSPACE_NOW })
  })

  it('answers 409 for the last administrator, untouched', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'admin-1',
      groups: [ADMIN],
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      workspaceId: workspace.id,
      userId: 'admin-1',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_LAST_ADMIN',
    })
    expect(await members.isActiveMember('admin-1', workspace.id)).toBe(true)
  })

  it('answers 404 for an account that is not a member', async () => {
    const { workspace, useCase } = await setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      workspaceId: workspace.id,
      userId: 'stranger',
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_MEMBER_NOT_FOUND',
    })
  })
})
