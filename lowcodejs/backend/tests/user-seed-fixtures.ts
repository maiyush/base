import {
  AREA_CAPABILITY,
  ROLE,
  TOKEN_PURPOSE,
  TOKEN_STATUS,
  USER_STATUS,
} from '@lowcodejs/shared'
import type {
  Group,
  Permission,
  User,
  WorkspaceMember,
  ValueOf,
} from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import type { Document } from 'mongodb'
import supertest from 'supertest'
import { expect } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { MongoDocuments } from '#repositories/shared/mongo-documents'
import { kernel } from '#start/kernel'
import { createAuthenticatedUserInGroup } from '#tests/auth-fixtures'
import { normalizeSetCookie } from '#tests/cookie-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

/**
 * Account, group and membership fixtures of the `user`, `user-group`,
 * `authentication` and `workspace` specs, which created the same documents at length.
 */

/** The raw document a store collection's `findOne` returns. */
type FoundDoc<
  TStore extends { collection(): { findOne(filter: Document): unknown } },
> = NonNullable<
  Awaited<ReturnType<ReturnType<TStore['collection']>['findOne']>>
>

/**
 * An "Owner" group + an active account with a bcrypt password: the fixture of the
 * authentication specs (sign-in, password recovery).
 */
export async function seedUserWithPassword(
  options: {
    email?: string
    password?: string
    name?: string
    status?: ValueOf<typeof USER_STATUS>
  } = {},
): Promise<{ user: User; group: Group; password: string }> {
  const password = options.password ?? 'senha123'
  const hashedPassword = await bcrypt.hash(password, 10)

  const group = await stores.userGroups.create({
    name: 'Owner',
    slug: 'owner',
    permissions: [],
  })

  const user = await stores.users.create({
    name: options.name ?? 'Test User',
    email: options.email ?? 'test@example.com',
    password: hashedPassword,
    status: options.status ?? USER_STATUS.ACTIVE,
    group: group._id,
  })

  return { user, group, password }
}

/** The requested recovery code (`REQUESTED`) for the account. */
export async function seedRecoveryToken(
  userId: string,
  code: string,
  status: ValueOf<typeof TOKEN_STATUS> = TOKEN_STATUS.REQUESTED,
  purpose: ValueOf<typeof TOKEN_PURPOSE> = TOKEN_PURPOSE.PASSWORD_RECOVERY,
): Promise<void> {
  await stores.validationTokens.collection().insertOne({
    code: stores.validationTokens.hashCode(code),
    status,
    purpose,
    user: userId,
  })
}

/**
 * The whole recovery flow: account, live code and its validation, which is
 * the only path that issues the recovery-scoped session.
 */
export async function openRecoverySession(email: string): Promise<string[]> {
  const { user } = await seedUserWithPassword({ email })
  await seedRecoveryToken(user._id, '123456')

  const validated = await supertest(kernel.server)
    .post('/authentication/recovery/validate-code')
    .send({ code: '123456', email })

  expect(validated.statusCode).toBe(200)

  return normalizeSetCookie(validated.headers['set-cookie'])
}

/**
 * Its own group + an account, for the `user/users` specs. The default is the
 * "Manager / A" pair of the trash specs; "Customer / John Doe" comes in as an option.
 * `status` only goes into the document when requested, as in the specs.
 */
export async function seedUser(
  options: {
    groupName?: string
    groupSlug?: string
    groupPermissions?: string[]
    name?: string
    email?: string
    password?: string
    status?: ValueOf<typeof USER_STATUS>
    trashed?: boolean
  } = {},
): Promise<{ user: User; group: Group }> {
  const slug = options.groupSlug ?? ROLE.MANAGER
  // The slug is unique per plane (`uniq_workspace_slug`) and `createAuthenticatedUser` already
  // seeds the system groups (MANAGER among them): reuse the group instead of creating a twin.
  const existing = await TenantScope.runInInstallationScope(() =>
    stores.userGroups.read({ slug, trashed: false }),
  )
  const group =
    existing ??
    (await stores.userGroups.create({
      name: options.groupName ?? 'Manager',
      slug,
      permissions: options.groupPermissions ?? [],
    }))

  const user = await stores.users.create({
    name: options.name ?? 'A',
    email: options.email ?? 'a@x.com',
    password: options.password ?? 'p',
    group: group._id,
    ...(options.status && { status: options.status }),
    ...(options.trashed && { trashed: true, trashedAt: new Date() }),
  })

  return { user, group }
}

/** The non-MASTER actor with `MANAGE_USERS` of the `user/users` specs. */
export async function createUsersManager(
  overrides: { email?: string; name?: string } = {},
): ReturnType<typeof createAuthenticatedUserInGroup> {
  return createAuthenticatedUserInGroup({
    groupSlug: 'GESTOR_DE_CONTAS',
    groupName: 'Gestor de contas',
    permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
    ...overrides,
  })
}

/** The installation group with slug `slug` (the system ones: `ROLE.*`). */
export async function installationGroup(
  slug: string,
): Promise<FoundDoc<MongoDocuments<Group>>> {
  return TenantScope.runInInstallationScope(() =>
    orFail(stores.userGroups.collection().findOne({ slug, trashed: false })),
  )
}

/**
 * The installation "Escada" group that encompasses `targetId`: the shortcut through the
 * `encompasses` closure the privilege guards must refuse.
 */
export async function ladderGroup(targetId: string): Promise<Group> {
  return TenantScope.runInInstallationScope(() =>
    stores.userGroups.create({
      name: 'Escada',
      slug: 'escada',
      permissions: [],
      encompasses: [targetId],
    }),
  )
}

/** A "Custom" group with a unique slug, for the `user-group/user-groups` specs. */
export async function seedUserGroup(
  options: {
    name?: string
    slug?: string
    permissions?: string[]
    trashed?: boolean
  } = {},
): Promise<Group> {
  return stores.userGroups.create({
    name: options.name ?? 'Custom',
    slug: options.slug ?? 'custom-' + Date.now(),
    permissions: options.permissions ?? [],
    ...(options.trashed && { trashed: true, trashedAt: new Date() }),
  })
}

/** The permission with slug `slug`, which the fixture already seeded. */
export async function permissionBySlug(
  slug: string,
): Promise<FoundDoc<MongoDocuments<Permission>>> {
  return orFail(stores.permissions.collection().findOne({ slug }))
}

/** The account membership in the workspace. */
export async function membershipOf(
  workspaceId: string,
  userId: string,
): Promise<FoundDoc<MongoDocuments<WorkspaceMember>>> {
  return orFail(
    stores.workspaceMembers
      .collection()
      .findOne({ workspace: workspaceId, user: userId }),
  )
}
