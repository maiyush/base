import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateFake } from '#services/date/date.fake'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { materializationMocks } from '#tests/relationship-fixtures'
import {
  OWNER_ID,
  seedTable,
  TABLE_NOW,
  tableMocks,
} from '#tests/table-fixtures'

import WorkspaceTableSchemaImportUseCase from './schema-import.use-case'

const YAML = `tables:
  - name: Clientes
    fields:
      - name: Nome
        type: TEXT_SHORT
  - name: Pedidos
    fields:
      - name: Titulo
        type: TEXT_SHORT
`

function setup(
  tables: TableMemoryRepository,
): WorkspaceTableSchemaImportUseCase {
  const fields = new FieldMemoryRepository()
  return configureServiceTest({
    service: WorkspaceTableSchemaImportUseCase,
    mocks: [
      ...materializationMocks(),
      ...tableMocks(tables, fields),
      provide(SlugService, new SlugService(new DateFake(TABLE_NOW))),
      provide(TableRepository, tables),
      // No RELATIONSHIP in the schema: neither is reached.
      provide(FieldRepository, fields),
      provide(PermissionService, {}),
    ],
  })
}

describe('tables > schema-import', () => {
  it('provisions every table of the schema', async () => {
    const tables = new TableMemoryRepository()

    const result = await setup(tables).execute({
      yaml: YAML,
      actor: actorOf(OWNER_ID),
    })

    if (result.isLeft()) throw result.value
    expect(result.value.errors).toEqual([])
    expect(result.value.created.map((table) => table.slug)).toEqual([
      'clientes',
      'pedidos',
    ])
    expect(await tables.activeDetailBySlug('pedidos')).toMatchObject({
      name: 'Pedidos',
    })
  })

  it('reports a slug another table holds, trash included, and creates the rest', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })

    const result = await setup(tables).execute({
      yaml: YAML,
      actor: actorOf(OWNER_ID),
    })

    if (result.isLeft()) throw result.value
    expect(result.value.created.map((table) => table.slug)).toEqual(['pedidos'])
    expect(result.value.errors).toEqual([
      {
        name: 'Clientes',
        message: "Já existe uma tabela com o slug 'clientes'",
      },
    ])
  })

  it('answers 422 SCHEMA_IMPORT_NOTHING_CREATED when every table is refused', async () => {
    const tables = new TableMemoryRepository()
    seedTable(tables, { slug: 'clientes', trashed: true, trashedAt: TABLE_NOW })
    seedTable(tables, { slug: 'pedidos', trashed: true, trashedAt: TABLE_NOW })

    const result = await setup(tables).execute({
      yaml: YAML,
      actor: actorOf(OWNER_ID),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SCHEMA_IMPORT_NOTHING_CREATED',
      errors: {
        Clientes: "Já existe uma tabela com o slug 'clientes'",
        Pedidos: "Já existe uma tabela com o slug 'pedidos'",
      },
    })
  })
})
