import { describe, expect, it } from 'vitest'

import { MemoryWorld } from '#tests/memory-world-fixtures'
import {
  seedSelfRelationship,
  seedTable,
  TABLE_NOW,
} from '#tests/table-fixtures'

import WorkspaceTableDeleteUseCase from './delete.use-case'

describe('tables > delete', () => {
  it('purges a table from the trash, with its relationships', async () => {
    const w = new MemoryWorld({ now: TABLE_NOW })
    const table = seedTable(w.tables, {
      slug: 'clientes',
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    await seedSelfRelationship(w.definitions, table)

    const result = await w
      .build(WorkspaceTableDeleteUseCase)
      .execute({ locale: 'pt-BR', slug: 'clientes' })

    expect(result.isRight()).toBe(true)
    expect(await w.definitions.hasTouchingTable(table._id)).toBe(false)
    expect(await w.tables.detailBySlug('clientes')).toBeNull()
  })

  it('answers 409 TABLE_NOT_TRASHED for a live table', async () => {
    const w = new MemoryWorld({ now: TABLE_NOW })
    const table = seedTable(w.tables, { slug: 'clientes' })
    await seedSelfRelationship(w.definitions, table)

    const result = await w
      .build(WorkspaceTableDeleteUseCase)
      .execute({ locale: 'pt-BR', slug: 'clientes' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'TABLE_NOT_ARCHIVED',
    })
    expect(await w.definitions.hasTouchingTable(table._id)).toBe(true)
    expect(await w.tables.detailBySlug('clientes')).not.toBeNull()
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown slug', async () => {
    const result = await new MemoryWorld()
      .build(WorkspaceTableDeleteUseCase)
      .execute({ locale: 'pt-BR', slug: 'nada' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
