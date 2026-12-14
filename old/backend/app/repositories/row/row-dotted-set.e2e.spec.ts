import { beforeEach, describe, expect, it } from 'vitest'

import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  rowCollection,
  rowRepository,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * A subfield `$set` (`_source.sourceId`) on a jsonb column: on Mongo it writes the
 * subfield; on Postgres the translator did not find the `_source.sourceId` column and
 * brought the update down with a 500.
 */
describe('E2E Row > dotted $set on an object', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('writes the subfield without losing the siblings, on both databases', async () => {
    const { user } = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: user._id,
      slug: 'origem-pontilhada',
    })
    const rows = await rowCollection(table)

    await rowRepository().importFromSource(table, {
      connectionId: 'c1',
      collection: 'clientes',
      userId: String(user._id),
      items: [{ sourceId: 'antigo', values: { name: 'Linha' } }],
    })

    await rowRepository().updateMany(
      table,
      { '_source.connectionId': 'c1' },
      { '_source.sourceId': 'novo' },
    )

    const saved = await rows.findOne({ '_source.connectionId': 'c1' })
    expect(saved?._source).toMatchObject({
      connectionId: 'c1',
      collection: 'clientes',
      sourceId: 'novo',
    })
  })
})
