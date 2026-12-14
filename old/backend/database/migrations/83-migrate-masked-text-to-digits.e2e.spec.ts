import { FIELD_FORMAT } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { Database } from '#repositories/shared/database'
import { MigrationScriptHelper } from '#tests/migration-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * CPF, CNPJ and phone were written with the mask (divergence #23). 83
 * rewrites only a value in the full mask; the rest stays as it was (6.106).
 */
describe('migration 83: cpf, cnpj and phone as digits only', () => {
  it('swaps the mask for the digits and leaves what does not match', async () => {
    const { client, dataName } = Database.requireDatabase()
    const data = client.db(dataName)
    // The rows below are written straight into a Mongo collection: the
    // installation says Mongo, or on the Postgres suite the migration reads
    // the SQL table and never sees them (TASKS 20.35).
    await MigrationScriptHelper.installationSetting({ DATA_DRIVER: 'mongo' })

    await seedTable({
      owner: new ObjectId().toHexString(),
      fields: [
        fieldPayload({ name: 'CPF', slug: 'cpf', format: FIELD_FORMAT.CPF }),
        fieldPayload({
          name: 'Fone',
          slug: 'fone',
          format: FIELD_FORMAT.PHONE,
        }),
        fieldPayload({ name: 'Nome', slug: 'nome' }),
      ],
    })
    await data.collection('products').insertMany([
      { name: 'a', cpf: '529.982.247-25', fone: '(11) 93456-7890', nome: 'x' },
      { name: 'b', cpf: '11144477735', fone: '1134567890', nome: 'y' },
      { name: 'c', cpf: '529.982', fone: null, nome: '529.982.247-25' },
    ])

    const result = await MigrationScriptHelper.runMigrationScript(
      '83-migrate-masked-text-to-digits',
      ['--force'],
    )
    expect(result.code).toBe(0)

    const rows = await data
      .collection('products')
      .find({}, { projection: { _id: 0, name: 1, cpf: 1, fone: 1, nome: 1 } })
      .sort({ name: 1 })
      .toArray()
    expect(rows).toEqual([
      { name: 'a', cpf: '52998224725', fone: '11934567890', nome: 'x' },
      { name: 'b', cpf: '11144477735', fone: '1134567890', nome: 'y' },
      { name: 'c', cpf: '529.982', fone: null, nome: '529.982.247-25' },
    ])
  })
})
