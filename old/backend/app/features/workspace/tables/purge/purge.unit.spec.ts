import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  OWNER_ID,
  seedSelfRelationship,
  seedTable,
  TABLE_NOW,
} from '#tests/table-fixtures'

import WorkspaceTablePurgeUseCase from './purge.use-case'

describe('tables > empty-trash', () => {
  it('purges only the trashed tables the actor owns', async () => {
    const w = new MemoryWorld({ now: TABLE_NOW })
    const mine = seedTable(w.tables, {
      slug: 'minha',
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    seedTable(w.tables, { slug: 'viva' })
    const other = seedTable(w.tables, {
      slug: 'alheia',
      owner: UserFactory.makeUser({ _id: 'other' }),
      members: [],
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    await seedSelfRelationship(w.definitions, mine)
    await seedSelfRelationship(w.definitions, other)

    const result = await w
      .build(WorkspaceTablePurgeUseCase)
      .execute({ actor: actorOf(OWNER_ID) })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await w.definitions.hasTouchingTable(mine._id)).toBe(false)
    expect(await w.definitions.hasTouchingTable(other._id)).toBe(true)
    expect(await w.tables.detailBySlug('minha')).toBeNull()
    expect(await w.tables.detailBySlug('alheia')).not.toBeNull()
    expect(await w.tables.detailBySlug('viva')).not.toBeNull()
  })
})
