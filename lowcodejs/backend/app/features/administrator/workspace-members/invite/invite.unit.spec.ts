import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Workspace } from '#domain/workspace/workspace.entity'
import { UserRepository } from '#repositories/user/user.repository'
import { UserGroupRepository } from '#repositories/user-group/user-group.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import WorkspaceService from '#services/workspace/workspace.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  WORKSPACE_NOW,
  groupOf,
  seedMember,
  seedWorkspace,
  workspaceServiceFor,
} from '#tests/workspace-fixtures'

import AdministratorWorkspaceMemberInviteUseCase from './invite.use-case'

const ADMIN = 'admin-group'
const EDITOR = 'editor-group'

async function setup(): Promise<{
  readonly workspace: Workspace
  readonly members: WorkspaceMemberMemoryRepository
  readonly useCase: AdministratorWorkspaceMemberInviteUseCase
}> {
  const workspaces = new WorkspaceMemoryRepository()
  const members = new WorkspaceMemberMemoryRepository({
    groups: [groupOf(ADMIN), groupOf(EDITOR)],
  })
  const workspace = await seedWorkspace(workspaces)
  // The actor administers the workspace through the ADMIN group.
  await seedMember(members, {
    workspace: workspace.id,
    user: 'actor-1',
    groups: [ADMIN],
  })
  const useCase = configureServiceTest({
    service: AdministratorWorkspaceMemberInviteUseCase,
    mocks: [
      provide(WorkspaceMemberRepository, members),
      provide(
        WorkspaceService,
        workspaceServiceFor(workspaces, members, {
          capabilities: {
            [ADMIN]: [AREA_CAPABILITY.MANAGE_WORKSPACE],
            [EDITOR]: [AREA_CAPABILITY.MANAGE_WORKSPACE],
          },
        }),
      ),
      provide(UserRepository, {
        findActiveView: async (id: string): Promise<{ _id: string } | null> => {
          if (id === 'ghost') return null
          return { _id: id }
        },
      }),
      provide(UserGroupRepository, {
        // Only the two groups belong to the workspace.
        listActiveInWorkspace: async (
          _workspaceId: string,
          ids: string[],
        ): Promise<Array<{ _id: string }>> =>
          ids
            .filter((id) => id === ADMIN || id === EDITOR)
            .map((id) => ({ _id: id })),
      }),
    ],
  })
  return { workspace, members, useCase }
}

describe('members > invite', () => {
  it('links the account with the groups, recording who invited', async () => {
    const { workspace, members, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: [EDITOR],
      actor: actorOf('actor-1'),
    })

    expect(result.value).toMatchObject({
      user: 'user-2',
      groups: [{ _id: EDITOR }],
      invitedBy: 'actor-1',
    })
    expect(
      (await members.findActiveOf(workspace.id, 'user-2'))?.snapshot(),
    ).toMatchObject({ groups: [EDITOR], invitedBy: 'actor-1' })
  })

  it('reuses the link in the trash instead of creating a second one', async () => {
    const { workspace, members, useCase } = await setup()
    const old = await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [ADMIN],
    })
    old.remove(WORKSPACE_NOW)
    await members.save(old)

    await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: [EDITOR],
      actor: actorOf('actor-1'),
    })

    expect(
      (await members.findActiveOf(workspace.id, 'user-2'))?.snapshot(),
    ).toMatchObject({ id: old.id, groups: [EDITOR], trashed: false })
  })

  it('answers 409 for an account that is a member already', async () => {
    const { workspace, members, useCase } = await setup()
    await seedMember(members, {
      workspace: workspace.id,
      user: 'user-2',
      groups: [ADMIN],
    })

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: [EDITOR],
      actor: actorOf('actor-1'),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_MEMBER_EXISTS',
    })
    expect(
      (await members.findActiveOf(workspace.id, 'user-2'))?.groups,
    ).toEqual([ADMIN])
  })

  it('answers 400 for a group of another workspace', async () => {
    const { workspace, members, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: ['foreign-group'],
      actor: actorOf('actor-1'),
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'WORKSPACE_GROUP_MISMATCH',
    })
    expect(await members.findOf(workspace.id, 'user-2')).toBeNull()
  })

  it('answers 403 when the groups grant what the actor does not hold', async () => {
    const { workspace, members, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: [ADMIN, EDITOR],
      actor: actorOf('outsider'),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CANNOT_GRANT_UNHELD_PERMISSION',
    })
    expect(await members.findOf(workspace.id, 'user-2')).toBeNull()
  })

  it('answers 404 for an account that does not exist', async () => {
    const { workspace, useCase } = await setup()

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'ghost',
      groups: [EDITOR],
      actor: actorOf('actor-1'),
    })

    expect(result.value).toMatchObject({ status: 404, code: 'USER_NOT_FOUND' })
  })

  // Two simultaneous invites both read "no link" and both insert: the unique
  // index `{ workspace, user }` refuses the second, which is the same 409.
  it('answers 409 when the unique index refuses a concurrent insert', async () => {
    const { workspace, members, useCase } = await setup()
    members.enroll = async (): Promise<never> => {
      throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    }

    const result = await useCase.execute({
      workspaceId: workspace.id,
      user: 'user-2',
      groups: [EDITOR],
      actor: actorOf('actor-1'),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'WORKSPACE_MEMBER_EXISTS',
    })
  })
})
