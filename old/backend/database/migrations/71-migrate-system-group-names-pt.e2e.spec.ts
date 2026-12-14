import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/** The system groups seeded in English are shown in Portuguese. */
describe('migration 71: system group names in Portuguese', () => {
  it('renames only the system groups still carrying the old name', async () => {
    const { client, systemName } = Database.requireDatabase()
    const groups = client.db(systemName).collection('user-groups')

    const administrator = new ObjectId()
    const manager = new ObjectId()
    const renamedByOwner = new ObjectId()
    const custom = new ObjectId()
    await groups.insertMany([
      { _id: administrator, slug: 'ADMINISTRATOR', name: 'Administrator' },
      { _id: manager, slug: 'MANAGER', name: 'Manager' },
      { _id: renamedByOwner, slug: 'REGISTERED', name: 'Clientes' },
      { _id: custom, slug: 'vendas', name: 'Manager' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '71-migrate-system-group-names-pt',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const nameOf = async (_id: ObjectId): Promise<unknown> =>
      (await groups.findOne({ _id }))?.name

    expect(await nameOf(administrator)).toBe('Administrador')
    expect(await nameOf(manager)).toBe('Gerente')
    expect(await nameOf(renamedByOwner)).toBe('Clientes')
    expect(await nameOf(custom)).toBe('Manager')
  })
})
