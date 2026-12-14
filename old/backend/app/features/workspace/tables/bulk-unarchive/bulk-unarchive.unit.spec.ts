import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import { OWNER_ID, seedTable, TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceTableBulkUnarchiveUseCase from './bulk-unarchive.use-case'

const TRASHED = { trashed: true, trashedAt: TABLE_NOW }

describe('tables > bulk-restore', () => {
  it('restores the owned tables and skips a slug a live table holds', async () => {
    const tables = new TableMemoryRepository()
    const free = seedTable(tables, { slug: 'livre', ...TRASHED })
    const clash = seedTable(tables, { slug: 'ocupado', ...TRASHED })
    seedTable(tables, { slug: 'ocupado' })
    const foreign = seedTable(tables, {
      slug: 'alheia',
      owner: UserFactory.makeUser({ _id: 'other' }),
      members: [],
      ...TRASHED,
    })

    const result = await new WorkspaceTableBulkUnarchiveUseCase(
      tables,
      new I18nService(),
    ).execute({
      ids: [free._id, clash._id, foreign._id],
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toEqual({ modified: 1, skipped: ['ocupado'] })
    expect(await tables.detail(free._id)).toMatchObject({ trashed: false })
    expect(await tables.detail(clash._id)).toMatchObject({ trashed: true })
    expect(await tables.detail(foreign._id)).toMatchObject({ trashed: true })
  })

  it('leaves `skipped` out when nothing collides', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, TRASHED)

    const result = await new WorkspaceTableBulkUnarchiveUseCase(
      tables,
      new I18nService(),
    ).execute({
      ids: [table._id],
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toEqual({ modified: 1 })
  })
})
