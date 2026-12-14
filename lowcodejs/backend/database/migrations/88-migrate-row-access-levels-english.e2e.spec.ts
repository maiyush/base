import { FIELD_TYPE } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * The row-access default levels were `INTERNO`, `RESTRITO` and `SIGILOSO`. 88
 * swaps all three in the settings, the field options and the rows, together (8.3).
 */
describe('migration 88: row-access levels in English', () => {
  it('swaps settings, options and rows, and leaves a custom value', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const { table } = await seedTable({
      owner: new ObjectId().toHexString(),
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Visibilidade',
          slug: 'visibility',
          type: FIELD_TYPE.DROPDOWN,
          dropdown: [
            { id: 'PUBLIC', label: 'Public', color: '#22c55e' },
            { id: 'INTERNO', label: 'Interno', color: '#3b82f6' },
            { id: 'SIGILOSO', label: 'Secreto', color: '#ef4444' },
            { id: 'VIP', label: 'Vip', color: '#6b7280' },
          ],
        }),
      ],
    })
    const tableId = String(table._id)

    const extension = new ObjectId()
    await system.collection('extensions').insertOne({
      _id: extension,
      extensionId: 'row-access',
      pkg: 'core',
      tableSettings: {},
    })
    await system.collection('extension-workspace-states').insertOne({
      workspace: null,
      extension,
      tableSettings: {
        [tableId]: {
          visibility: {
            enabled: true,
            fieldSlug: 'visibility',
            values: ['PUBLIC', 'INTERNO', 'SIGILOSO', 'VIP'],
            groupMatrix: { PUBLIC: [], INTERNO: ['g1'], SIGILOSO: [], VIP: [] },
            defaultValue: 'INTERNO',
          },
        },
      },
    })
    const products = await rowCollection(table)
    const ids = new Map<string, string>()
    const seeded = { a: 'INTERNO', b: 'SIGILOSO', c: 'VIP' }
    for (const [name, level] of Object.entries(seeded)) {
      const { insertedId } = await products.insertOne({
        nome: name,
        visibility: [level],
      })
      ids.set(name, insertedId)
    }

    const result = await MigrationScriptHelper.runMigrationScript(
      '88-migrate-row-access-levels-english',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const state = await system
      .collection('extension-workspace-states')
      .findOne({ extension })
    expect(state?.tableSettings[tableId].visibility).toMatchObject({
      values: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'VIP'],
      groupMatrix: {
        PUBLIC: [],
        INTERNAL: ['g1'],
        CONFIDENTIAL: [],
        VIP: [],
      },
      defaultValue: 'INTERNAL',
    })

    const field = await system
      .collection('fields')
      .findOne({ slug: 'visibility' }, { sort: { _id: -1 } })
    expect(field?.dropdown).toMatchObject([
      { id: 'PUBLIC', label: 'Public' },
      { id: 'INTERNAL', label: 'Internal' },
      { id: 'CONFIDENTIAL', label: 'Secreto' },
      { id: 'VIP', label: 'Vip' },
    ])

    const expected = { a: 'INTERNAL', b: 'CONFIDENTIAL', c: 'VIP' }
    for (const [name, level] of Object.entries(expected)) {
      const row = await products.findOne({ _id: ids.get(name) ?? null })
      expect(row?.['visibility']).toEqual([level])
    }
  })
})
