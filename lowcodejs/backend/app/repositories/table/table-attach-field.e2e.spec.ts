import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { Table as TableEntity } from '#domain/table/table.entity'
import TableMongoRepository from '#repositories/table/table.mongo.repository'
import type { TableRepository } from '#repositories/table/table.repository'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * `attachField`/`detachField` rewrote `fields`, the `fieldOrder*` and the whole
 * `_schema` from the `table` the caller had at hand. Two
 * fields created at the same time started from the same copy, and the second erased
 * the first from the table -- the field existed, but the table did not list it.
 */
describe('E2E TableRepository > attach/detach concorrentes', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('two fields attached from the same copy both stay', async () => {
    const { user } = await createAuthenticatedUser()
    const { table } = await seedTable({ owner: user._id, slug: 'concorrente' })
    const entity = await orFail(stores.tables.read({ _id: table._id }))

    const first = stores.fields.entity(
      await stores.fields.create(fieldPayload({ name: 'Um', slug: 'um' })),
    )
    const second = stores.fields.entity(
      await stores.fields.create(fieldPayload({ name: 'Dois', slug: 'dois' })),
    )

    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)
    await Promise.all([
      tables.attachField(
        entity._id,
        TableEntity.fieldAttachment(entity, first),
      ),
      tables.attachField(
        entity._id,
        TableEntity.fieldAttachment(entity, second),
      ),
    ])

    const after = await orFail(
      stores.tables.collection().findOne({ _id: table._id }),
    )
    const ids = after.fields.map(String)
    expect(ids).toContain(first._id)
    expect(ids).toContain(second._id)
    expect(after.fieldOrderList.map(String)).toEqual(
      expect.arrayContaining([first._id, second._id]),
    )
    expect(after._schema).toHaveProperty('um')
    expect(after._schema).toHaveProperty('dois')
  })

  it('detaching removes the field without losing what was attached after the copy', async () => {
    const { user } = await createAuthenticatedUser()
    const { table, fields } = await seedTable({
      owner: user._id,
      slug: 'concorrente-2',
      fields: [fieldPayload({ name: 'Velho', slug: 'velho' })],
    })
    const stale = await orFail(stores.tables.read({ _id: table._id }))
    const tables = getInstanceByToken<TableRepository>(TableMongoRepository)

    const fresh = stores.fields.entity(
      await stores.fields.create(fieldPayload({ name: 'Novo', slug: 'novo' })),
    )
    await tables.attachField(
      stale._id,
      TableEntity.fieldAttachment(stale, fresh),
    )
    const old = stores.fields.entity(itemAt(fields, 0))
    await tables.detachField(stale._id, { id: old._id, slug: old.slug })

    const after = await orFail(
      stores.tables.collection().findOne({ _id: table._id }),
    )
    const ids = after.fields.map(String)
    expect(ids).toContain(fresh._id)
    expect(ids).not.toContain(String(itemAt(fields, 0)._id))
    expect(after._schema).not.toHaveProperty('velho')
    expect(after._schema).toHaveProperty('novo')
  })
})
