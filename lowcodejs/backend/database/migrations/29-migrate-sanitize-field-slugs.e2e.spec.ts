import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * A field slug with a dot (slugify without `strict`) broke every `$set` on the row.
 * 29 swaps the slug, the key in `_schema`, in the orders and in the rows; the
 * `--dry-run` only lists.
 */
describe('migration 29: field slug with a special character', () => {
  it('the dry-run does not write and the run renames everywhere', async () => {
    const { client, systemName, dataName } = Database.requireDatabase()
    const system = client.db(systemName)
    const data = client.db(dataName)
    const fields = system.collection('fields')
    const tables = system.collection('tables')
    const { insertedId: fieldId } = await fields.insertOne({
      name: 'Processo n.',
      slug: 'processo-n.',
      type: 'TEXT_SHORT',
    })
    const { insertedId: tableId } = await tables.insertOne({
      slug: 'processos',
      fields: [fieldId],
      fieldOrderList: ['processo-n.'],
      order: { field: 'processo-n.' },
      _schema: { 'processo-n.': { type: 'String' } },
    })
    await data.collection('processos').insertOne({ 'processo-n.': '123' })

    const dry = await MigrationScriptHelper.runMigrationScript(
      '29-migrate-sanitize-field-slugs',
      ['--dry-run'],
    )
    expect(dry.code).toBe(0)
    expect((await fields.findOne({ _id: fieldId }))?.slug).toBe('processo-n.')

    const result = await MigrationScriptHelper.runMigrationScript(
      '29-migrate-sanitize-field-slugs',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const slug = String((await fields.findOne({ _id: fieldId }))?.slug)
    expect(slug).toMatch(/^processo-n[a-z0-9-]*$/)
    const table = await tables.findOne({ _id: tableId })
    expect(table?._schema).toEqual({ [slug]: { type: 'String' } })
    expect(table?.fieldOrderList).toEqual([slug])
    expect(table?.order).toEqual({ field: slug })
    expect(
      await data
        .collection('processos')
        .findOne({}, { projection: { _id: 0 } }),
    ).toEqual({ [slug]: '123' })
  })
})
