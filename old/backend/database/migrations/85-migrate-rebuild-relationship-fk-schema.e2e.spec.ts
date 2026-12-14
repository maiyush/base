import {
  FIELD_TYPE,
  RELATIONSHIP_ON_DELETE,
  RELATIONSHIP_SIDE,
  SCHEMA_TYPE,
} from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { ObjectIds } from '#repositories/shared/object-id'
import { MigrationScriptHelper } from '#tests/migration-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * Before 2.29 the `_schema` of the table that owns the FK of a 1:N kept the path
 * as a list: in Postgres the column became a list (`[id]`) and the mirror came out empty,
 * and the row without a link kept `[]`. 85 rebuilds the schema and removes the list.
 * Runs on both databases (`test:e2e` and `test:e2e:postgres`).
 */
describe('migration 85: relationship FK schema rebuilt', () => {
  it('rebuilds the schema of the FK owner and removes the list from the rows', async () => {
    const owner = new ObjectId().toHexString()
    const categorias = await seedTable({
      owner,
      slug: 'categorias',
      name: 'Categorias',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const name = categorias.fields[0]
    if (!name) throw new Error('campo nome nao semeado')
    const office = await (
      await rowCollection(categorias.table)
    ).insertOne({ nome: 'Escritório' })
    const officeId = String(office.insertedId)

    // The shape before the fix: the FK path as a list in `_schema` (in
    // Postgres, the column is born `text[]`), with the OWNS_FK role already on the field.
    const fk = {
      type: SCHEMA_TYPE.OBJECT_ID,
      required: false,
      ref: String(categorias.table._id),
    }
    const products = await seedTable({
      owner,
      slug: 'produtos',
      name: 'Produtos',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({
          name: 'Categoria',
          slug: 'categoria',
          type: FIELD_TYPE.RELATIONSHIP,
          multiple: false,
          relationship: {
            table: {
              _id: String(categorias.table._id),
              slug: 'categorias',
            },
            field: { _id: String(name._id), slug: 'nome' },
            order: 'asc',
            relationshipId: new ObjectId().toHexString(),
            side: RELATIONSHIP_SIDE.SOURCE,
            onDelete: RELATIONSHIP_ON_DELETE.SET_NULL,
            mirror: { multiple: true, visible: true },
          },
        }),
      ],
      schemaExtras: { categoria: [fk] },
    })
    const stale = await rowCollection(products.table)
    await stale.insertOne({ nome: 'Caneta', categoria: [officeId] })
    await stale.insertOne({ nome: 'Borracha', categoria: [] })

    const result = await MigrationScriptHelper.runMigrationScript(
      '85-migrate-rebuild-relationship-fk-schema',
      ['--force'],
    )
    expect(result.code, result.stderr).toBe(0)
    // The row count belongs to the driver: in Postgres the column ALTER already removes the
    // list; in Mongo it is the pass over the rows.
    expect(result.stdout, result.stderr).toContain('1 tabela(s) refeita(s)')

    const fixed = await orFail(stores.tables.read({ _id: products.table._id }))
    expect(fixed._schema?.['categoria']).toEqual(fk)
    const rows = await (
      await rowCollection(fixed)
    )
      .find({}, { sort: { nome: 1 } })
      .toArray()
    expect(
      rows.map((row) => [row['nome'], ObjectIds.idOfOrNull(row['categoria'])]),
    ).toEqual([
      ['Borracha', null],
      ['Caneta', officeId],
    ])

    // Second pass: nothing to redo.
    const again = await MigrationScriptHelper.runMigrationScript(
      '85-migrate-rebuild-relationship-fk-schema',
      ['--force'],
    )
    expect(again.code, again.stderr).toBe(0)
    expect(again.stdout).toContain('0 tabela(s) refeita(s), 0 row(s)')
  })
})
