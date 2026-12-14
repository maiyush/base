import { TABLE_PROFILE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import { OWNER_ID, seedTable, TABLE_NOW } from '#tests/table-fixtures'

import WorkspaceTableBulkArchiveUseCase from './bulk-archive.use-case'

describe('tables > bulk-trash', () => {
  it('trashes only the live tables the actor owns or co-owns', async () => {
    const tables = new TableMemoryRepository()
    const mine = seedTable(tables, { slug: 'minha' })
    const shared = seedTable(tables, {
      slug: 'compartilhada',
      owner: UserFactory.makeUser({ _id: 'other' }),
      members: [{ user: OWNER_ID, profile: TABLE_PROFILE.OWNER }],
    })
    const foreign = seedTable(tables, {
      slug: 'alheia',
      owner: UserFactory.makeUser({ _id: 'other' }),
      members: [],
    })
    const useCase = new WorkspaceTableBulkArchiveUseCase(
      tables,
      new DateFake(TABLE_NOW),
      new I18nService(),
    )

    const result = await useCase.execute({
      ids: [mine._id, shared._id, foreign._id],
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toEqual({ modified: 2 })
    expect(await tables.detail(mine._id)).toMatchObject({
      trashed: true,
      trashedAt: TABLE_NOW,
    })
    expect(await tables.detail(shared._id)).toMatchObject({ trashed: true })
    expect(await tables.detail(foreign._id)).toMatchObject({ trashed: false })
  })

  it('counts nothing for a table already in the trash', async () => {
    const tables = new TableMemoryRepository()
    const table = seedTable(tables, { trashed: true, trashedAt: TABLE_NOW })
    const useCase = new WorkspaceTableBulkArchiveUseCase(
      tables,
      new DateFake(TABLE_NOW),
      new I18nService(),
    )

    const result = await useCase.execute({
      ids: [table._id],
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toEqual({ modified: 0 })
  })
})
