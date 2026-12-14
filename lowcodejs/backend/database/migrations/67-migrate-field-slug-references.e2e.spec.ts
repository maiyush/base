import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'

/**
 * 29 renamed the field slugs with a special character and left the old one in
 * three places: relationship definition, conditional fields and row-access.
 */
describe('migration 67: slug references after 29', () => {
  it('updates by id where there is an id, and by name in row-access', async () => {
    const { client, systemName } = Database.requireDatabase()
    const system = client.db(systemName)

    const processField = new ObjectId()
    const validUntilField = new ObjectId()
    await system.collection('fields').insertMany([
      { _id: processField, name: 'Processo SEI n°.:', slug: 'processo-sei-no' },
      { _id: validUntilField, name: 'Válido até.', slug: 'valido-ate' },
    ])
    const table = new ObjectId()
    await system.collection('tables').insertOne({
      _id: table,
      slug: 'processos',
      fields: [processField, validUntilField],
    })

    await system.collection('relationship-definitions').insertOne({
      source: { field: { _id: processField, slug: 'processo-sei-n.' } },
      target: { field: { _id: new ObjectId(), slug: 'sem-campo' } },
    })
    await system.collection('conditional_fields_configs').insertOne({
      rules: [
        {
          id: 'r1',
          sourceFieldId: String(processField),
          sourceFieldSlug: 'processo-sei-n.',
        },
      ],
    })
    await system.collection('extension-workspace-states').insertOne({
      tableSettings: {
        [String(table)]: {
          dateWindow: {
            mode: 'field-range',
            validFromSlug: 'processo-sei-no',
            validUntilSlug: 'valido-ate.',
          },
        },
      },
    })

    const result = await MigrationScriptHelper.runMigrationScript(
      '67-migrate-field-slug-references',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const definition = await system
      .collection('relationship-definitions')
      .findOne({})
    expect(definition?.source.field.slug).toBe('processo-sei-no')
    // A field that no longer exists: stays as is.
    expect(definition?.target.field.slug).toBe('sem-campo')

    const config = await system
      .collection('conditional_fields_configs')
      .findOne({})
    expect(config?.rules[0].sourceFieldSlug).toBe('processo-sei-no')

    const state = await system
      .collection('extension-workspace-states')
      .findOne({})
    expect(state?.tableSettings[String(table)].dateWindow).toEqual({
      mode: 'field-range',
      validFromSlug: 'processo-sei-no',
      validUntilSlug: 'valido-ate',
    })
  })
})
