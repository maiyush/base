import type { User as UserRecord } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'

import type { UserCreateInput, UserStatus } from '#domain/user/user.entity'
import { User } from '#domain/user/user.entity'
import UserPolicy from '#policies/user.policy'
import type { UserMemoryRepository } from '#repositories/user/user.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import UserService from '#services/user/user.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { provide } from '#tests/di-fixtures'
import type { UserMetadataValidatorFake } from '#tests/user-metadata-validator-fake'
import { metadataMocks } from '#tests/user-metadata-validator-fake'

/** The instant every account unit spec runs at. */
export const USER_NOW = new Date('2026-10-16T12:00:00Z')

/** The id of the actor every account action receives. */
export const USER_ACTOR_ID = 'actor-1'

/** What a seeded account takes besides the creation input. */
export type UserSeed = Partial<UserCreateInput> & {
  readonly status?: UserStatus
}

/** A live account in the memory repository, with the given overrides. */
export async function seedUser(
  users: UserMemoryRepository,
  overrides: UserSeed = {},
): Promise<User> {
  const { status, ...input } = overrides
  const id = input.id ?? users.nextId()
  const created = User.create({
    id,
    name: 'Ana',
    email: `${id}@lowcodejs.test`,
    password: 'hash:Senha!Forte123',
    group: 'group-registered',
    ...input,
  })
  if (created.isLeft()) throw new Error(created.value.code)
  if (status) created.value.update({ status })
  await users.create(created.value)
  return created.value
}

/** An account in the trash of the memory repository. */
export async function seedTrashedUser(
  users: UserMemoryRepository,
  overrides: UserSeed = {},
): Promise<User> {
  const user = await seedUser(users, overrides)
  await users.trash([user.id], USER_NOW)
  return user
}

/** What the other aggregates answer to the account actions in a spec. */
export type UserWorld = {
  /** The members of the current workspace; `null` is the installation. */
  readonly memberIds?: ReadonlyArray<string> | null
  /** Ids the policy refuses as a target (privileged, shared...). */
  readonly protectedIds?: ReadonlyArray<string>
  /** Ids that own a live table. */
  readonly tableOwners?: ReadonlyArray<string>
  /** The metadata validator the action asks; accepts everything by default. */
  readonly metadata?: UserMetadataValidatorFake
}

/** The record of what the `UserService` was asked to clean. */
export type UserServiceCalls = { orphanChecks: string[][] }

/**
 * The collaborators of the account actions: the memory repository and the
 * other modules answered by `world` at the boundary. The policy refuses only
 * the `protectedIds`; the workspace cut is `memberIds`.
 */
export function userMocks(
  users: UserMemoryRepository,
  world: UserWorld = {},
  calls: UserServiceCalls = { orphanChecks: [] },
): ServiceMock[] {
  const memberIds = world.memberIds ?? null
  const inPlane = (id: string): boolean =>
    memberIds === null || memberIds.includes(id)
  const allowed = async (
    _actor: UserRecord | null,
    target: UserRecord | null,
  ): Promise<boolean> => !(world.protectedIds ?? []).includes(target?._id ?? '')

  return [
    ...metadataMocks(world.metadata),
    provide(UserRepository, users),
    provide(DateContract, new DateFake(USER_NOW)),
    provide(WorkspaceService, {
      isInCurrentPlane: async (id: string): Promise<boolean> => inPlane(id),
      filterToCurrentPlane: async (ids: string[]): Promise<string[]> =>
        ids.filter(inPlane),
      currentPlaneMemberIds: async (): Promise<string[] | null> => {
        if (memberIds === null) return null
        return [...memberIds]
      },
    }),
    provide(UserPolicy, {
      update: allowed,
      updateCredentials: allowed,
      removeAccount: allowed,
      trash: allowed,
      delete: allowed,
    }),
    provide(UserService, {
      ownsActiveTables: async (id: string): Promise<boolean> =>
        (world.tableOwners ?? []).includes(id),
      dropOrphanMemberships: async (ids: string[]): Promise<void> => {
        calls.orphanChecks.push([...ids])
      },
    }),
  ]
}
