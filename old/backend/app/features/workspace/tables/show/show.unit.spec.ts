import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  OWNER_ID,
  seedTable,
  TABLE_NOW,
  tableMocks,
} from '#tests/table-fixtures'

import WorkspaceTableShowUseCase from './show.use-case'

const SCRIPTS = {
  onLoad: { code: 'load()' },
  beforeSave: { code: 'before()' },
  afterSave: { code: 'after()' },
}

/** `manages`: the actor may update the table (and so read its scripts). */
function setup(
  tables: TableMemoryRepository,
  manages: boolean,
): WorkspaceTableShowUseCase {
  return configureServiceTest({
    service: WorkspaceTableShowUseCase,
    mocks: [
      ...tableMocks(tables, new FieldMemoryRepository()),
      provide(PermissionService, {
        authorize: async (): Promise<{ allowed: boolean }> => ({
          allowed: manages,
        }),
      }),
      provide(UserRepository, {
        findActiveView: async (): Promise<null> => null,
      }),
      provide(TableRepository, tables),
    ],
  })
}

describe('tables > show', () => {
  it('brings the scripts to who may update the table', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', methods: SCRIPTS })

    const result = await setup(tables, true).execute({
      slug: 'clientes',
      actor: actorOf(OWNER_ID),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({ slug: 'clientes', methods: SCRIPTS })
  })

  it('blanks the scripts, and the owner e-mail for a visitor', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', methods: SCRIPTS })

    const result = await setup(tables, false).execute({
      slug: 'clientes',
      actor: null,
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      methods: {
        onLoad: { code: '' },
        beforeSave: { code: '' },
        afterSave: { code: '' },
      },
      owner: { _id: OWNER_ID },
    })
    expect(result.value).not.toHaveProperty('owner.email')
  })

  it('hides a trashed table from who does not manage it', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })

    const hidden = await setup(tables, false).execute({
      slug: 'clientes',
      actor: actorOf('visitor'),
      locale: 'pt-BR',
    })
    const shown = await setup(tables, true).execute({
      slug: 'clientes',
      actor: actorOf(OWNER_ID),
      locale: 'pt-BR',
    })

    expect(hidden.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(shown.value).toMatchObject({ slug: 'clientes', trashed: true })
  })
})
