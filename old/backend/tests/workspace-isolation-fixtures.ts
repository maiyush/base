import { randomUUID } from 'node:crypto'

import {
  AREA_CAPABILITY,
  TABLE_PERMISSION,
  USER_STATUS,
} from '@lowcodejs/shared'

import { TenantScope } from '#core/tenant-scope'
import {
  createIsolatedWorkspace,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * Isolation between workspaces: **what belongs to one workspace does not reach the other**,
 * neither through reading, nor writing, nor administration. Each route proves its
 * part in its own spec, starting from this pair.
 *
 * The two workspaces have different members, and neither of them has instance
 * authority: an installation MASTER bypasses every workspace guard by
 * design, and a spec that used it would measure the bypass, not the isolation.
 */
export const ISOLATION_CAPABILITIES = [
  TABLE_PERMISSION.CREATE_TABLE,
  TABLE_PERMISSION.VIEW_TABLE,
  TABLE_PERMISSION.UPDATE_TABLE,
  TABLE_PERMISSION.REMOVE_TABLE,
  TABLE_PERMISSION.CREATE_FIELD,
  TABLE_PERMISSION.VIEW_FIELD,
  TABLE_PERMISSION.CREATE_ROW,
  TABLE_PERMISSION.VIEW_ROW,
  AREA_CAPABILITY.MANAGE_MENU,
  AREA_CAPABILITY.MANAGE_WORKSPACE,
  AREA_CAPABILITY.MANAGE_USERS,
  AREA_CAPABILITY.MANAGE_TOOLS,
  // The extension table scope route requires MANAGE_PLUGINS; without it the
  // leak case stopped at 403 before exercising the isolation.
  AREA_CAPABILITY.MANAGE_PLUGINS,
]

/** Resets what the isolation cases write, in both planes. */
export async function resetIsolationSuite(): Promise<void> {
  await resetSuite(
    stores.workspaceMembers,
    stores.workspaces,
    stores.tables,
    stores.fields,
    stores.menus,
  )
  // Scoped: the cleanup runs outside a request, and without waiving the scope
  // `deleteMany` throws "Escopo ausente".
  await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
    await stores.notification.collection().deleteMany({})
    await stores.errorLogs.collection().deleteMany({})
    await stores.extensionWorkspaceStates.collection().deleteMany({})
  })
}

/** The `alpha` and `beta` workspaces, each one with its administrator member. */
export async function makeIsolationPair(): Promise<{
  alpha: IsolatedWorkspace
  beta: IsolatedWorkspace
}> {
  const alpha = await createIsolatedWorkspace({
    slug: 'alpha',
    permissionSlugs: ISOLATION_CAPABILITIES,
  })
  const beta = await createIsolatedWorkspace({
    slug: 'beta',
    permissionSlugs: ISOLATION_CAPABILITIES,
  })

  return { alpha, beta }
}

/**
 * Puts an existing account into `target` as a member whose group there holds
 * `permissionIds` (none by default): the shared account of the cross-workspace
 * takeover cases.
 */
export async function joinWorkspace(
  target: IsolatedWorkspace,
  userId: string,
  permissionIds: string[] = [],
): Promise<void> {
  const group = await TenantScope.runWithWorkspaceScope(target.workspace, () =>
    stores.userGroups.create({
      name: `Grupo ${userId}`,
      slug: `GROUP_${userId}`,
      permissions: permissionIds,
    }),
  )
  await stores.workspaceMembers.create({
    workspace: target.workspace._id,
    user: userId,
    groups: [group._id],
  })
}

/**
 * An account that exists only in `target`, as one created from inside the
 * workspace. `installationPermissionIds` go to its installation group: with
 * an area capability there the account has installation authority.
 */
export async function createWorkspaceOnlyAccount(
  target: IsolatedWorkspace,
  installationPermissionIds: string[] = [],
): Promise<string> {
  const suffix = randomUUID()
  const group = await TenantScope.runInInstallationScope(() =>
    stores.userGroups.create({
      name: `Conta ${suffix}`,
      slug: `ACCOUNT_${suffix}`,
      permissions: installationPermissionIds,
    }),
  )
  const user = await stores.users.create({
    name: `Conta ${suffix}`,
    email: `only-${suffix}@example.com`,
    password: 'hash',
    status: USER_STATUS.ACTIVE,
    group: group._id,
  })
  await joinWorkspace(target, user._id)
  return user._id
}
