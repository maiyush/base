import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * F8-15: 53 gave `USE_INSTALLATION_IMPORT` to every group with `MANAGE_TOOLS`.
 * 79 takes the capability away from whoever inherited it, except MASTER and ADMINISTRATOR.
 */
describe('migration 79: USE_INSTALLATION_IMPORT only for MASTER and ADMINISTRATOR', () => {
  it('removes the inherited capability and leaves the rest', async () => {
    const { client, systemName } = Database.requireDatabase()
    const db = client.db(systemName)
    const permissions = db.collection('permissions')
    const groups = db.collection('user-groups')

    const manageTools = new ObjectId()
    const installationImport = new ObjectId()
    const cloneTable = new ObjectId()
    await permissions.insertMany([
      { _id: manageTools, slug: 'MANAGE_TOOLS' },
      { _id: installationImport, slug: 'USE_INSTALLATION_IMPORT' },
      { _id: cloneTable, slug: 'USE_CLONE_TABLE' },
    ])

    const inherited = [manageTools, installationImport, cloneTable]
    const master = new ObjectId()
    const administrator = new ObjectId()
    const manager = new ObjectId()
    const custom = new ObjectId()
    const grantedByHand = new ObjectId()
    await groups.insertMany([
      { _id: master, slug: 'MASTER', permissions: inherited },
      { _id: administrator, slug: 'ADMINISTRATOR', permissions: inherited },
      { _id: manager, slug: 'MANAGER', permissions: inherited },
      { _id: custom, slug: 'operacao', permissions: inherited },
      // Without MANAGE_TOOLS: it did not come from 53.
      {
        _id: grantedByHand,
        slug: 'importacao',
        permissions: [installationImport],
      },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '79-migrate-revoke-inherited-installation-import',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const permissionsOf = async (_id: ObjectId): Promise<string[]> => {
      const group = await groups.findOne({ _id })
      const list: unknown = group?.permissions
      if (!Array.isArray(list)) return []
      return list.map(String)
    }

    expect(await permissionsOf(master)).toContain(String(installationImport))
    expect(await permissionsOf(administrator)).toContain(
      String(installationImport),
    )
    expect(await permissionsOf(manager)).toEqual([
      String(manageTools),
      String(cloneTable),
    ])
    expect(await permissionsOf(custom)).toEqual([
      String(manageTools),
      String(cloneTable),
    ])
    expect(await permissionsOf(grantedByHand)).toEqual([
      String(installationImport),
    ])
  })
})
