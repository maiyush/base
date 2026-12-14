import { beforeAll, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { useContainer } from '#tests/di-fixtures'
import { stores } from '#tests/stores-fixtures'

import SeedPermissions from './1720448435-permissions.seed'
import SeedUserGroups from './1720448445-user-group.seed'

const TABLE_PERMISSIONS = [
  'CREATE_TABLE',
  'UPDATE_TABLE',
  'REMOVE_TABLE',
  'VIEW_TABLE',
  'CREATE_FIELD',
  'UPDATE_FIELD',
  'REMOVE_FIELD',
  'VIEW_FIELD',
  'CREATE_ROW',
  'UPDATE_ROW',
  'REMOVE_ROW',
  'VIEW_ROW',
  'EXPORT_ROW_CSV',
  'IMPORT_ROW_CSV',
]

/**
 * The state the seeders leave in the API suite (X-01, B-SEED-002/003): the
 * whole capability catalog and the four installation system groups, each one
 * with the capabilities of its role.
 */
describe('seeders: capabilities and system groups', () => {
  // The seeder resolves the services through the registry, as on boot.
  beforeAll(useContainer)

  async function slugsOf(ids: string[]): Promise<string[]> {
    const found = await stores.permissions
      .collection()
      .find({ _id: { $in: ids } })
      .toArray()
    return found.map((permission) => permission.slug).sort()
  }

  it('the catalog brings the 28 capabilities', async () => {
    await SeedPermissions()
    const slugs = (
      await stores.permissions
        .collection()
        .find({ trashed: { $ne: true } })
        .toArray()
    )
      .map((permission) => permission.slug)
      .sort()

    expect(slugs).toEqual(
      [
        ...TABLE_PERMISSIONS,
        'MANAGE_USERS',
        'MANAGE_MENU',
        'MANAGE_USER_GROUPS',
        'MANAGE_SETTINGS',
        'MANAGE_TOOLS',
        'MANAGE_PLUGINS',
        'MANAGE_CHAT',
        'MANAGE_WORKSPACE',
        'USE_CLONE_TABLE',
        'USE_TABLE_IMPORT_EXPORT',
        'USE_TEST_DATA_GENERATOR',
        'USE_INSTALLATION_IMPORT',
        'USE_PASSWORD_VAULT',
        'USE_BPM_MODELER',
      ].sort(),
    )
  })

  it('the four installation system groups with the role capabilities', async () => {
    await SeedPermissions()
    await SeedUserGroups()

    const groups = await TenantScope.runInInstallationScope(() =>
      stores.userGroups
        .collection()
        .find({
          slug: { $in: ['MASTER', 'ADMINISTRATOR', 'MANAGER', 'REGISTERED'] },
        })
        .toArray(),
    )
    const bySlug = new Map<string, string[]>()
    for (const group of groups)
      bySlug.set(
        group.slug,
        await slugsOf(
          (group.permissions ?? []).map((id: unknown) => String(id)),
        ),
      )

    expect([...bySlug.keys()].sort()).toEqual([
      'ADMINISTRATOR',
      'MANAGER',
      'MASTER',
      'REGISTERED',
    ])
    expect(bySlug.get('MASTER')).toEqual(
      expect.arrayContaining([
        'MANAGE_WORKSPACE',
        'USE_CLONE_TABLE',
        'USE_TABLE_IMPORT_EXPORT',
        'USE_TEST_DATA_GENERATOR',
        'USE_INSTALLATION_IMPORT',
        'USE_BPM_MODELER',
        'USE_PASSWORD_VAULT',
      ]),
    )
    expect(bySlug.get('ADMINISTRATOR')).toEqual(
      [
        ...TABLE_PERMISSIONS,
        'MANAGE_USERS',
        'MANAGE_MENU',
        'MANAGE_CHAT',
      ].sort(),
    )
    expect(bySlug.get('MANAGER')).toEqual(
      [...TABLE_PERMISSIONS, 'MANAGE_CHAT'].sort(),
    )
    expect(bySlug.get('REGISTERED')).toEqual(
      [
        'VIEW_TABLE',
        'VIEW_FIELD',
        'VIEW_ROW',
        'CREATE_ROW',
        'EXPORT_ROW_CSV',
        'IMPORT_ROW_CSV',
        'MANAGE_CHAT',
      ].sort(),
    )
  })
})
