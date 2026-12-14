import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { itemAt } from '#tests/item-fixtures'
import { MigrationScriptHelper } from '#tests/migration-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * A table with a slug field (`rowSlugFieldId`) and a row without `sharedRowSlug`: 87
 * does what 72 did not and generates the slug from the field value, unique in the table.
 * Runs on both databases (`test:e2e` and `test:e2e:postgres`).
 */
describe('migration 87: row slug from the slug field (fix of 72)', () => {
  it('generates the missing slug, without repeating one already used', async () => {
    const { table, fields } = await seedTable({
      owner: new ObjectId().toHexString(),
      slug: 'clientes',
      name: 'Clientes',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    await stores.tables
      .collection()
      .updateOne(
        { _id: table._id },
        { $set: { rowSlugFieldId: String(itemAt(fields, 0)._id) } },
      )
    const rows = await rowCollection(table)
    await rows.insertOne({ nome: 'Ana', sharedRowSlug: 'ana' })
    const { insertedId } = await rows.insertOne({
      nome: 'Ana',
      sharedRowSlug: null,
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '87-migrate-backfill-row-slugs-by-field-fix',
      ['--force'],
    )
    expect(result.code, result.stderr).toBe(0)
    expect(result.stdout).toContain('1 row(s) com slug preenchido')

    const filled = await rows.findOne({ _id: insertedId })
    expect(filled?.['sharedRowSlug']).toMatch(/^ana-.+/)

    const again = await MigrationScriptHelper.runMigrationScript(
      '87-migrate-backfill-row-slugs-by-field-fix',
      ['--force'],
    )
    expect(again.code, again.stderr).toBe(0)
    expect(again.stdout).toContain('0 row(s) com slug preenchido')
  })
})
