import { randomUUID } from 'node:crypto'

import {
  PERMISSION_TARGET,
  ROLE,
  USER_STATUS,
  type TABLE_PERMISSION,
} from '@lowcodejs/shared'
import type { TablePermissions, Merge, ValueOf } from '@lowcodejs/shared'
import bcrypt from 'bcryptjs'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { expect, it } from 'vitest'

import { PgIdentifier } from '#core/pg-identifier'
import { TenantScope } from '#core/tenant-scope'
import { PERMISSION_SEEDS } from '#database/seeders/1720448435-permissions.seed'
import { Database } from '#repositories/shared/database'
import UserGroupService from '#services/user-group/user-group.service'
import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { mergeSetCookies, normalizeSetCookie } from '#tests/cookie-fixtures'
import { stores } from '#tests/stores-fixtures'

export type AuthenticatedUser = {
  user: { _id: string; email: string; name: string }
  cookies: string[]
  permissions: string[]
  workspace: { _id: string; slug: string; dataDatabase: string }
}

const TEST_WORKSPACE_SLUG = 'test-workspace'

/**
 * The suite's single workspace. Both helpers share the same workspace on
 * purpose: a restricted user created for a 403 test must see the
 * resources created by the MASTER user; in separate workspaces the response
 * would become 404 and the test would pass for the wrong reason.
 *
 * It points to the suite's own `DB_DATA_DATABASE` (which is already disposable,
 * one per run) instead of the database derived from the slug that
 * `WorkspaceService` would use; that way the specs' rows land where the
 * test kernel's `dataDb()` already points.
 */
export async function ensureTestWorkspace(): Promise<{
  _id: string
  slug: string
  dataDatabase: string
}> {
  const existing = await stores.workspaces
    .collection()
    .findOne({ slug: TEST_WORKSPACE_SLUG })

  if (existing) {
    return {
      _id: existing._id.toString(),
      slug: existing.slug,
      dataDatabase: existing.dataDatabase,
    }
  }

  const created = await stores.workspaces.create({
    name: 'Padrão',
    slug: TEST_WORKSPACE_SLUG,
    dataDatabase: Env.DB_DATA_DATABASE,
    storagePrefix: '',
    owner: new ObjectId(),
  })

  return {
    _id: created._id.toString(),
    slug: created.slug,
    dataDatabase: created.dataDatabase,
  }
}

export async function createAuthenticatedUser(
  overrides?: Partial<{ email: string; password: string; name: string }>,
): Promise<AuthenticatedUser> {
  const password = overrides?.password ?? 'password123'
  const hashedPassword = await bcrypt.hash(password, 10)

  // The permissions and the system groups are born where they are born in production: the
  // seeder list and `ensureSystemGroups`. The suite built both by hand, and
  // built them **wrong** — one permission short (`MANAGE_CHAT` was missing) and
  // a single MASTER group with all of them, an environment no `pnpm seed`
  // produces. A spec that passed like that proved nothing about production.
  await stores.permissions.collection().bulkWrite(
    PERMISSION_SEEDS.map(({ slug, ...rest }) => ({
      updateOne: {
        filter: { slug },
        update: { $set: { slug, ...rest } },
        upsert: true,
      },
    })),
  )
  const permissions = await stores.permissions
    .collection()
    .find({ trashed: false })
    .toArray()

  const workspace = await ensureTestWorkspace()
  const userGroupService =
    getInstanceByToken<UserGroupService>(UserGroupService)

  // The four system groups, in both planes: the account resolves the closure in the
  // installation (the specs do not send `X-Workspace`), and the membership needs
  // a group of the workspace itself.
  const installationGroups = await userGroupService.ensureSystemGroups(null)
  const workspaceGroups = await userGroupService.ensureSystemGroups(
    workspace._id,
  )

  const group = installationGroups.find((item) => item.slug === ROLE.MASTER)
  const workspaceGroup = workspaceGroups.find(
    (item) => item.slug === ROLE.MASTER,
  )

  if (!group || !workspaceGroup) {
    throw new Error(
      '[auth.helper] grupo MASTER ausente após ensureSystemGroups',
    )
  }

  const user = await createMember({
    name: overrides?.name ?? 'Test User',
    email: overrides?.email ?? `test-${randomUUID()}@example.com`,
    hashedPassword,
    group: group._id,
    workspaceId: workspace._id,
    workspaceGroup: workspaceGroup._id,
  })

  return {
    user,
    cookies: await signIn(user.email, password),
    permissions: permissions.map((p) => p._id.toString()),
    workspace,
  }
}

type GroupUserOptions = {
  groupSlug: string
  groupName: string
  permissionSlugs: string[]
  email?: string
  password?: string
  name?: string
}

/**
 * Creates an authenticated user in a non-MASTER group with an explicit set of
 * permissions. Used by the DENIAL tests (403): the group slug, in upper
 * case, derives the `role` in the JWT, and `permissionSlugs` defines the capabilities in the
 * closure. Permissions are upserted by slug so as not to duplicate.
 *
 * `groupId` is the **installation** group — the same one the specs' unscoped
 * `findOne({ slug })` returned, for being the first of the two created.
 */
export async function createAuthenticatedUserInGroup(
  options: GroupUserOptions,
): Promise<Merge<AuthenticatedUser, { groupId: string }>> {
  const password = options.password ?? 'password123'
  const hashedPassword = await bcrypt.hash(password, 10)

  const permissionIds = await ensurePermissions(options.permissionSlugs)

  // Same workspace as the MASTER user: the 403 test needs the resource to
  // exist and be visible, otherwise the response becomes 404 and the test passes for the
  // wrong reason.
  const workspace = await ensureTestWorkspace()

  // Same reason as the MASTER helper: the account resolves the closure in the installation, and the
  // membership needs a group of the workspace itself.
  // The group of a slug is unique per plane (partial unique index): a second user
  // in the same group reuses it instead of creating a twin.
  const ensureGroup = async (): Promise<{ _id: string }> => {
    const existing = await stores.userGroups
      .collection()
      .findOne({ slug: options.groupSlug, trashed: false })
    if (existing) return { _id: existing._id.toString() }
    return stores.userGroups.create({
      name: options.groupName,
      slug: options.groupSlug,
      permissions: permissionIds,
    })
  }
  const group = await TenantScope.runInInstallationScope(ensureGroup)

  const workspaceGroup = await TenantScope.runWithWorkspaceScope(
    workspace,
    ensureGroup,
  )

  const user = await createMember({
    name: options.name ?? 'Restricted User',
    email: options.email ?? `restricted-${randomUUID()}@example.com`,
    hashedPassword,
    group: group._id,
    workspaceId: workspace._id,
    workspaceGroup: workspaceGroup._id,
  })

  return {
    user,
    cookies: await signIn(user.email, password),
    permissions: permissionIds,
    workspace,
    groupId: group._id.toString(),
  }
}

/**
 * An account authenticated in a group with no permission at all, in the same workspace as the
 * MASTER: the actor of the 403 cases that only need "someone who cannot".
 */
export async function createOutsider(): Promise<{ cookies: string[] }> {
  const outsider = await createAuthenticatedUserInGroup({
    groupSlug: 'sem-acesso',
    groupName: 'Sem acesso',
    permissionSlugs: [],
  })
  return { cookies: outsider.cookies }
}

/**
 * An account that only sees the table: its group has `capabilities` in the closure, but the
 * table seeded with `permissions` only binds the group to VIEW_TABLE. The actor of the
 * table action 403 cases, which each spec used to build at length.
 */
export async function createTableViewer(
  capabilities: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
): Promise<{ cookies: string[]; permissions: TablePermissions }> {
  const viewer = await createAuthenticatedUserInGroup({
    groupSlug: 'LEITOR',
    groupName: 'Leitor',
    permissionSlugs: ['VIEW_TABLE', ...capabilities],
  })
  return {
    cookies: viewer.cookies,
    permissions: groupBinding(viewer.groupId, ['VIEW_TABLE']),
  }
}

/**
 * The GROUP binding of a group on each requested action. Spread it over the preset
 * (`{ ...TablePresets.defaultPermissions(id), ...groupBinding(id, actions) }`) or
 * use it alone, like the forum fixture.
 */
export function groupBinding(
  groupId: string,
  actions: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
): TablePermissions {
  return grantBinding(
    { kind: PERMISSION_TARGET.GROUP, group: groupId },
    actions,
  )
}

/** The same `binding` on each requested action. */
export function grantBinding(
  binding: { kind: ValueOf<typeof PERMISSION_TARGET>; group: string | null },
  actions: ReadonlyArray<ValueOf<typeof TABLE_PERMISSION>>,
): TablePermissions {
  const permissions: TablePermissions = {}
  for (const action of actions) permissions[action] = { ...binding }
  return permissions
}

/**
 * The account and the workspace membership: the pair the user creators
 * wrote at length.
 */
async function createMember(options: {
  name: string
  email: string
  hashedPassword: string
  group: string
  workspaceId: string
  workspaceGroup: string
}): Promise<AuthenticatedUser['user']> {
  const user = await stores.users.create({
    name: options.name,
    email: options.email,
    password: options.hashedPassword,
    status: USER_STATUS.ACTIVE,
    group: options.group,
    groups: [options.group],
  })

  await stores.workspaceMembers.create({
    workspace: options.workspaceId,
    user: user._id,
    groups: [options.workspaceGroup],
  })

  return { _id: user._id.toString(), email: user.email, name: user.name }
}

/**
 * Sign-in through the route, returning the session cookies.
 *
 * `throwOnFail`: a refused sign-in returns empty cookies, and the next test
 * gets 401 -- which an isolation case reads as "blocked", proving nothing.
 */
export async function signIn(
  email: string,
  password: string,
  options: { throwOnFail?: boolean } = {},
): Promise<string[]> {
  const response = await supertest(kernel.server)
    .post('/authentication/sign-in')
    .send({ email, password })

  if (options.throwOnFail && response.statusCode !== 204) {
    throw new Error(
      `sign-in do membro falhou (${response.statusCode}): ${JSON.stringify(response.body)}`,
    )
  }

  return normalizeSetCookie(response.headers['set-cookie'])
}

/**
 * Two accounts open in the same browser: the second becomes active and the first goes
 * into the `accountSessions` map, kept by its refresh token.
 */
export async function openTwoAccounts(): Promise<{
  first: AuthenticatedUser
  second: AuthenticatedUser
  inactiveAccountId: string
  cookies: string
}> {
  const first = await createAuthenticatedUser({
    email: 'first@example.com',
    name: 'First User',
  })
  const second = await createAuthenticatedUser({
    email: 'second@example.com',
    name: 'Second User',
  })

  const firstSignIn = await supertest(kernel.server)
    .post('/authentication/sign-in')
    .send({ email: first.user.email, password: 'password123' })

  const secondSignIn = await supertest(kernel.server)
    .post('/authentication/sign-in')
    .set('Cookie', mergeSetCookies([firstSignIn.headers['set-cookie']]))
    .send({ email: second.user.email, password: 'password123' })

  return {
    first,
    second,
    inactiveAccountId: first.user._id,
    cookies: mergeSetCookies([
      firstSignIn.headers['set-cookie'],
      secondSignIn.headers['set-cookie'],
    ]),
  }
}

/** Upsert of the permissions by slug, returning the ids in the requested order. */
async function ensurePermissions(
  slugs: ReadonlyArray<string>,
): Promise<string[]> {
  const ids: string[] = []

  for (const slug of slugs) {
    const existing = await stores.permissions.collection().findOne({ slug })
    if (existing) {
      ids.push(existing._id.toString())
      continue
    }
    const permission = await stores.permissions.create({
      name: slug,
      slug,
      description: slug,
    })
    ids.push(permission._id)
  }

  return ids
}

export type IsolatedWorkspace = {
  workspace: { _id: string; slug: string; dataDatabase: string }
  member: AuthenticatedUser
}

/**
 * An **own** workspace, with a member that only exists in it. It is what the
 * isolation specs need and `ensureTestWorkspace` does not give: that one is a single
 * shared workspace, made for the 403 tests to see the same resource.
 *
 * The member is born with a **non-MASTER** installation group: instance
 * authority bypasses every workspace guard, and a spec that used it would be
 * measuring the bypass, not the isolation. Its authority comes only from the membership.
 *
 * The `dataDatabase` derives from the slug, as in production; two workspaces sharing the
 * same database would also share the row collections, and the isolation the
 * spec measures would cease to exist.
 */
export async function createIsolatedWorkspace(options: {
  slug: string
  permissionSlugs: string[]
  email?: string
  password?: string
}): Promise<IsolatedWorkspace> {
  const password = options.password ?? 'password123'
  const hashedPassword = await bcrypt.hash(password, 10)

  const workspace = await createWorkspace(options.slug)
  const permissionIds = await ensurePermissions(options.permissionSlugs)

  // The account's group, in the installation plane: it is where `instanceClosure` looks.
  // Its own slug (not MASTER) so the account does **not** have instance authority.
  const accountGroup = await TenantScope.runInInstallationScope(() =>
    stores.userGroups.create({
      name: `Membro ${options.slug}`,
      slug: `MEMBER_${constantCase(options.slug)}`,
      permissions: [],
    }),
  )

  const workspaceGroup = await workspaceAdminGroup(
    workspace,
    options.slug,
    permissionIds,
  )

  const user = await createMember({
    name: `Membro ${options.slug}`,
    // Without the slug: the local part goes past 64 characters with a slug of 21+, the
    // sign-in refuses the e-mail and the member is left without a session.
    email: options.email ?? `member-${randomUUID()}@example.com`,
    hashedPassword,
    group: accountGroup._id,
    workspaceId: workspace._id,
    workspaceGroup,
  })

  return {
    workspace,
    member: {
      user,
      cookies: await signIn(user.email, password, { throwOnFail: true }),
      permissions: permissionIds,
      workspace,
    },
  }
}

/**
 * The isolated workspace document.
 *
 * The `dataDatabase` derives from the data database **of this run**
 * (`test_data_<uuid>`), and not from `.env.test`: that way the workspace database
 * is born with the prefix the suite's `afterAll` drops, instead of leaving one
 * `lowcodejs_test_data_*` per spec on the server.
 *
 * The same 63-byte ceiling as `WorkspaceService.dataDatabaseFor`: this run's
 * prefix already has 46, and an 18-character slug blew Mongo's limit
 * ("db name must be at most 63 characters") as soon as the route touched the
 * workspace data database.
 */
async function createWorkspace(
  slug: string,
): Promise<IsolatedWorkspace['workspace']> {
  const { dataName } = Database.requireDatabase()
  const created = await stores.workspaces.create({
    name: slug,
    slug,
    dataDatabase: PgIdentifier.fit(`${dataName}_${slug.replace(/-/g, '_')}`),
    storagePrefix: `${slug}/`,
    owner: new ObjectId(),
  })

  return {
    _id: created._id.toString(),
    slug: created.slug,
    dataDatabase: created.dataDatabase,
  }
}

/** `my-slug` -> `MY_SLUG`: the suffix of the fixtures' group slugs. */
function constantCase(slug: string): string {
  return slug.toUpperCase().replace(/-/g, '_')
}

/** The workspace group: it is where all of the member's authority comes from. */
async function workspaceAdminGroup(
  workspace: IsolatedWorkspace['workspace'],
  slug: string,
  permissionIds: string[],
): Promise<string> {
  const group = await TenantScope.runWithWorkspaceScope(workspace, () =>
    stores.userGroups.create({
      name: `Admin ${slug}`,
      slug: `ADMIN_${constantCase(slug)}`,
      permissions: permissionIds,
    }),
  )
  return group._id
}

/**
 * Two isolated workspaces, `<prefix>-alpha` and `<prefix>-beta`, each one with its
 * own member (the specs' `makePair`/`createWorkspacePair`).
 *
 * `sameUser`: the alpha account also joins beta, with its admin group,
 * for the spec that measures the same account in two workspaces.
 */
export async function createIsolatedPair(
  prefix: string,
  permissionSlugs: string[],
  options: { sameUser?: boolean } = {},
): Promise<{ alpha: IsolatedWorkspace; beta: IsolatedWorkspace }> {
  const alpha = await createIsolatedWorkspace({
    slug: `${prefix}-alpha`,
    permissionSlugs,
  })

  if (!options.sameUser) {
    const beta = await createIsolatedWorkspace({
      slug: `${prefix}-beta`,
      permissionSlugs,
    })
    return { alpha, beta }
  }

  const workspace = await createWorkspace(`${prefix}-beta`)
  const workspaceGroup = await workspaceAdminGroup(
    workspace,
    `${prefix}-beta`,
    await ensurePermissions(permissionSlugs),
  )
  await stores.workspaceMembers.create({
    workspace: workspace._id,
    user: alpha.member.user._id,
    groups: [workspaceGroup],
  })

  return {
    alpha,
    beta: { workspace, member: { ...alpha.member, workspace } },
  }
}

/** A table created through the route, inside the workspace: born with the preset and the owner. */
export async function createTableViaApi(
  target: IsolatedWorkspace,
  name: string,
): Promise<{ _id: string; slug: string; name: string }> {
  const created = await supertest(kernel.server)
    .post('/tables')
    .set('Cookie', target.member.cookies)
    .set('x-workspace', target.workspace.slug)
    .send({ name })

  expect(created.statusCode).toBe(201)

  return {
    _id: String(created.body._id),
    slug: String(created.body.slug),
    name,
  }
}

/**
 * The pair of cases of the per-tool capability: whoever only has `denied` gets 403,
 * and whoever has `allowed` gets past the guard (the next status belongs to the case itself).
 * Registers both `it`s; call it inside the `describe`.
 */
export function expectCapabilityGate(options: {
  request: (cookies: string[]) => supertest.Test
  allowed: string[]
  denied?: string[]
}): void {
  const denied = options.denied ?? ['MANAGE_TOOLS']

  it(`refuses whoever only has ${denied.join(' + ')}`, async () => {
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'capacidade-negada',
      groupName: 'Capacidade negada',
      permissionSlugs: denied,
    })

    const response = await options.request(actor.cookies)
    expect(response.statusCode).toBe(403)
  })

  it(`accepts whoever has ${options.allowed.join(' + ')}`, async () => {
    const actor = await createAuthenticatedUserInGroup({
      groupSlug: 'capacidade-aceita',
      groupName: 'Capacidade aceita',
      permissionSlugs: options.allowed,
    })

    const response = await options.request(actor.cookies)
    expect(response.statusCode).not.toBe(403)
  })
}

/**
 * Deletes the accounts, the memberships, the groups of both planes and the workspaces.
 * The specs had this function copied byte for byte; it is the base of the reset of
 * whoever creates an isolated workspace.
 */
export async function cleanDatabase(): Promise<void> {
  await stores.users.collection().deleteMany({})
  await stores.workspaceMembers.collection().deleteMany({})
  // `UserGroup` is scoped: without waiving the scope `deleteMany` throws, and the
  // cleanup runs outside a request.
  await TenantScope.runUnfilteredAcrossWorkspaces(() =>
    stores.userGroups.collection().deleteMany({}),
  )
  await stores.workspaces.collection().deleteMany({})
}
