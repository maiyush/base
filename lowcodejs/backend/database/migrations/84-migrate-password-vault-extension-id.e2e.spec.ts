import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * The vault module moved from `senhas` to `passwords`: the catalogue document
 * keeps its `_id` (the workspace decisions point at it) and the menus follow.
 */
describe('migration 84: password vault extension id', () => {
  it('renames the module and the menus that point at it', async () => {
    const { client, systemName } = Database.requireDatabase()
    const db = client.db(systemName)

    const extensionId = new ObjectId()
    const menuByExtension = new ObjectId()
    const menuByUrl = new ObjectId()
    await db.collection('extensions').insertOne({
      _id: extensionId,
      pkg: 'apps',
      type: 'MODULE',
      extensionId: 'senhas',
      route: '/e/apps/senhas',
      manifestSnapshot: { id: 'senhas', route: '/e/apps/senhas' },
    })
    await db.collection('menus').insertMany([
      {
        _id: menuByExtension,
        extension: { pkg: 'apps', extensionId: 'senhas' },
        url: null,
      },
      { _id: menuByUrl, extension: null, url: '/e/apps/senhas/channels' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '84-migrate-password-vault-extension-id',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const extension = await db
      .collection('extensions')
      .findOne({ _id: extensionId })
    expect(extension?.extensionId).toBe('passwords')
    expect(extension?.route).toBe('/e/apps/passwords')
    expect(extension?.manifestSnapshot).toEqual({
      id: 'passwords',
      route: '/e/apps/passwords',
    })

    const menus = db.collection('menus')
    expect((await menus.findOne({ _id: menuByExtension }))?.extension).toEqual({
      pkg: 'apps',
      extensionId: 'passwords',
    })
    expect((await menus.findOne({ _id: menuByUrl }))?.url).toBe(
      '/e/apps/passwords/channels',
    )
  })
})
