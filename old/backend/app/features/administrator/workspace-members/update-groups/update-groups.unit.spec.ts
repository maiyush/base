import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Workspace } from '#domain/workspace/workspace.entity'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import WorkspaceService from '#services/workspace/workspace.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  groupOf,
  seedMember,
  seedWorkspace,
  workspaceServiceFor,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceMemberUpdateGroupsUseCase from './update-groups.use-case'

const ADMIN = 'admin-group'
const READER = 'reader-group'

async function setup(): Promise<{
  readonly workspace: Workspace
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceMemberUpdateGroupsUseCase
}> {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository({
    groups: [groupOf(ADMIN), groupOf(READER)],
  })
  const workspace = await seedWorkspace(workspaces)
  await seedMember(members, {
    workspace: workspace.id,
    user: 'admin-1',
    groups: [ADMIN],
  })
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceMemberUpdateGroupsUseCase,
    mocks: [
      provide(WorkspaceMemberRepository, members),
      provide(
        WorkspaceService,
        workspaceServiceFor(workspaces, members, {
          capabilities: {
            [ADMIN]: [
              AREA_CAPABILITY.MANAGE_WORKSPACE,
              AREA_CAPABILITY.MANAGE_USERS,
            ],
          },
        }),
      ),
      provide(UserGroupRepository, {
        listActiveInWorkspace: async (
          _workspaceId: string,
          ids: string[],
        ): Promise<Array<{ _id: string }>> =>
          ids
            .filter((id) => id === ADMIN || id === READER)
            .map((id) => ({ _id: id })),
      }),
    ],
  })
  return { workspace, members, useCase }
}

describe('members > update-groups', () => {
  it('swaps the member groups for the given set', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [READER],
    })

    const result = await useCase.execute({
      workspaceId: workspace.id,
      targetUserId: 'user-2',
      groups: [ADMIN],
      actor: actorOf('admin-1'),
    })

    expect(result.value).toMatchObject({ groups: [{ _id: ADMIN }] })
    expect(
      (await members.findActiveOf(workspace.id, 'user-2'))?.groups,
    ).toEqual([ADMIN])
  })

  it('answers 409 when demoting the last administrator, untouched', async () => {
    const { workspace, members, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      targetUserId: 'admin-1',
      groups: [READER],
      actor: actorOf('admin-1'),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_LAST_ADMIN',
    })
    expect(
      (await members.findActiveOf(workspace.id, 'admin-1'))?.groups,
    ).toEqual([ADMIN])
  })

  it('answers 403 when the groups grant what the actor does not hold', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'reader-1',
      groups: [READER],
    })
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [READER],
    })

    const result = await useCase.execute({
      workspaceId: workspace.id,
      targetUserId: 'user-2',
      groups: [ADMIN],
      actor: actorOf('reader-1'),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
  })

  it('answers 400 for a group of another workspace', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [READER],
    })

    const result = await useCase.execute({
      workspaceId: workspace.id,
      targetUserId: 'user-2',
      groups: ['foreign-group'],
      actor: actorOf('admin-1'),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'WORKSPACE_GROUP_MISMATCH',
    })
  })

  it('answers 404 for an account that is not a member', async () => {
    const { workspace, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      targetUserId: 'stranger',
      groups: [READER],
      actor: actorOf('admin-1'),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'WORKSPACE_MEMBER_NOT_FOUND',
    })
  })
})
