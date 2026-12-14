import type { Group } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'

import type { Workspace } from '#domain/workspace/workspace.entity'
import type { WorkspaceMember } from '#domain/workspace-member/workspace-member.entity'
import { UserRepository } from '#repositories/user/user.repository'
import type { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import type { WorkspaceOpening } from '#repositories/workspace/workspace.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import type { WorkspaceMemberMemoryRepository } from '#repositories/workspace-member/workspace-member.memory.repository'
import type { WorkspaceEnrollment } from '#repositories/workspace-member/workspace-member.repository'
import { WorkspaceMemberRepository } from '#repositories/workspace-member/workspace-member.repository'
import UserGroupService from '#services/user-group/user-group.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceService from '#services/workspace/workspace.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'

/** The instant every workspace unit spec runs at. */
export const WORKSPACE_NOW = new Date('2026-10-16T12:00:00Z')

/** The installation's data database in the unit specs. */
export const INSTALLATION_DATABASE = 'lowcode_data'

/** A workspace in the memory repository, with the given overrides. */
export async function seedWorkspace(
  workspaces: WorkspaceMemoryRepository,
  overrides: Partial<WorkspaceOpening> = {},
): Promise<Workspace> {
  return workspaces.open({
    name: 'Cliente A',
    slug: 'cliente-a',
    description: null,
    owner: 'owner-1',
    isDefault: false,
    installationDatabase: INSTALLATION_DATABASE,
    ...overrides,
  })
}

/** A trashed workspace in the memory repository, archived at `at`. */
export async function seedTrashedWorkspace(
  workspaces: WorkspaceMemoryRepository,
  overrides: Partial<WorkspaceOpening> = {},
  at: Date = WORKSPACE_NOW,
): Promise<Workspace> {
  const workspace = await seedWorkspace(workspaces, overrides)
  const archived = workspace.archive(at)
  if (archived.isLeft()) throw new Error(archived.value.code)
  await workspaces.save(workspace)
  return workspace
}

/** A membership in the memory repository. */
export async function seedMember(
  members: WorkspaceMemberMemoryRepository,
  enrollment: WorkspaceEnrollment,
): Promise<WorkspaceMember> {
  return members.enroll(enrollment)
}

/** A group with the given capabilities, as the catalog of a view holds it. */
export function groupOf(id: string, capabilities: string[] = []): Group {
  return {
    _id: id,
    name: id,
    slug: id,
    description: null,
    permissions: capabilities.map((slug) => ({
      _id: `permission-${slug}`,
      name: slug,
      slug,
      description: null,
      createdAt: WORKSPACE_NOW,
      updatedAt: null,
      trashed: false,
      trashedAt: null,
    })),
    encompasses: [],
    createdAt: WORKSPACE_NOW,
    updatedAt: null,
    trashed: false,
    trashedAt: null,
  }
}

/** What the other aggregates answer to the `WorkspaceService` in a spec. */
export type WorkspaceWorld = {
  /** The capabilities each group grants, by group id. */
  readonly capabilities?: Readonly<Record<string, ReadonlyArray<string>>>
  /** Accounts that are installation MASTER. */
  readonly masters?: ReadonlyArray<string>
}

/**
 * The real `WorkspaceService` and `WorkspaceLookupService` over the memory
 * repositories. The groups, the authority and the accounts are contracts of
 * other modules: the spec answers them at the boundary from `world`.
 */
export function workspaceServiceFor(
  workspaces: WorkspaceMemoryRepository,
  members: WorkspaceMemberMemoryRepository,
  world: WorkspaceWorld = {},
): WorkspaceService {
  const capabilities = world.capabilities ?? {}
  const masters = world.masters ?? []
  const lookup = configureServiceTest({
    service: WorkspaceLookupService,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceMemberRepository, members),
    ],
  })
  return configureServiceTest({
    service: WorkspaceService,
    mocks: [
      provide(WorkspaceRepository, workspaces),
      provide(WorkspaceMemberRepository, members),
      provide(WorkspaceLookupService, lookup),
      provide(UserGroupService, {
        systemGroup: async (
          workspaceId: string,
          slug: string,
        ): Promise<{ _id: string }> => ({ _id: `${slug}-of-${workspaceId}` }),
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (user: { _id: string } | null): Promise<boolean> =>
          user !== null && masters.includes(user._id),
        capabilitiesOfGroups: async (
          groupIds: string[],
        ): Promise<Set<string>> =>
          new Set(groupIds.flatMap((id) => capabilities[id] ?? [])),
      }),
      provide(UserRepository, {
        findActiveView: async (id: string): Promise<{ _id: string }> => ({
          _id: id,
        }),
      }),
    ],
  })
}
