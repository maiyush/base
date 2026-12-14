import { FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateFake } from '#services/date/date.fake'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { FIELD_NOW, seedFieldTable } from '#tests/field-fixtures'
import { materializationMocks } from '#tests/relationship-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldCreateUseCase from './create.use-case'

const ACTOR = '0000000000000000000000ac'

type Payload = Parameters<WorkspaceFieldCreateUseCase['execute']>[0]

function setup(
  tables: TableMemoryRepository = new TableMemoryRepository(),
  rows: Pick<RowRepository, 'sync'> = { sync: async (): Promise<void> => {} },
): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldCreateUseCase
} {
  const fields = new FieldMemoryRepository()
  const date = new DateFake(FIELD_NOW)
  const useCase = configureServiceTest({
    service: WorkspaceFieldCreateUseCase,
    mocks: [
      ...materializationMocks(),
      ...tableMocks(tables, fields),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(FieldRepository, fields),
      provide(SlugService, new SlugService(date)),
      provide(TableRepository, tables),
      provide(RowRepository, rows),
      provide(FieldValidationRuleRegistryService, {
        firstInapplicable: () => null,
      }),
    ],
  })
  return { tables, fields, useCase }
}

/** The POST of the creation screen. */
function body(changes: Partial<Payload> = {}): Payload {
  return {
    tableSlug: 'clientes',
    actor: actorOf(ACTOR),
    name: 'Prioridade',
    type: FIELD_TYPE.DROPDOWN,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    showInFilter: true,
    widthInForm: 50,
    widthInList: 10,
    widthInDetail: 50,
    tip: null,
    htmlContent: null,
    defaultValue: 'alta',
    dropdown: [{ id: 'alta', label: 'Alta' }],
    allowCustomDropdownOptions: false,
    allowCreateRelationshipRecords: false,
    fillWithCurrentUserWhenEmpty: false,
    fillWithCurrentUserGroupsWhenEmpty: false,
    category: [],
    ...changes,
  }
}

describe('fields > create', () => {
  it('opens the field with the slug of the name and the default of the type', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute(body())

    expect(result.isRight()).toBe(true)
    expect(fields.all()).toMatchObject([
      {
        name: 'Prioridade',
        slug: 'prioridade',
        type: FIELD_TYPE.DROPDOWN,
        defaultValue: ['alta'],
        group: null,
      },
    ])
    const table = await tables.activeDetailBySlug('clientes')
    expect(table?.fieldOrderList).toEqual([fields.all()[0]?._id])
  })

  it('opens the field visible in the three contexts when the body has no permissions', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute(body())

    expect(result.isRight()).toBe(true)
    expect(fields.all()[0]?.permissions).toEqual(
      FieldPresets.permissions(true, true, true),
    )
  })

  it('answers 409 FIELD_SLUG_IN_TRASH for the slug of a trashed field', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [
      FieldFactory.makeField({
        slug: 'prioridade',
        trashed: true,
        trashedAt: FIELD_NOW,
      }),
    ])

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_SLUG_IN_TRASH',
    })
    expect(fields.all()).toHaveLength(1)
  })

  it('answers 409 DROPDOWN_OPTION_ALREADY_EXISTS for repeated labels', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute(
      body({
        dropdown: [
          { id: 'a', label: 'Alta' },
          { id: 'b', label: 'alta ' },
        ],
      }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'DROPDOWN_OPTION_ALREADY_EXISTS',
    })
    expect(fields.all()).toEqual([])
  })

  it('answers 404 TABLE_NOT_FOUND for an unknown table', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(body({ tableSlug: 'nada' }))

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('removes the field document when attaching it to the table throws', async () => {
    const { tables, fields, useCase } = setup(
      new (class extends TableMemoryRepository {
        override async attachField(): Promise<null> {
          throw new Error('attachField failed')
        }
      })(),
    )
    seedFieldTable(tables, fields, [])

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_FIELD_CREATE_ERROR',
    })
    expect(fields.all()).toEqual([])
  })

  it('takes the group out of the table and removes its documents when a write after the attach throws', async () => {
    const { tables, fields, useCase } = setup(undefined, {
      sync: async (): Promise<void> => {
        throw new Error('sync failed')
      },
    })
    seedFieldTable(tables, fields, [])
    const before = await tables.activeDetailBySlug('clientes')

    const result = await useCase.execute(
      body({
        name: 'Itens',
        type: FIELD_TYPE.FIELD_GROUP,
        defaultValue: null,
        dropdown: [],
      }),
    )

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_FIELD_CREATE_ERROR',
    })
    expect(fields.all()).toEqual([])
    const after = await tables.activeDetailBySlug('clientes')
    expect(after?.fields).toEqual(before?.fields)
    expect(after?.groups).toEqual(before?.groups)
    expect(after?.fieldOrderList).toEqual(before?.fieldOrderList)
    expect(after?._schema).toEqual(before?._schema)
  })
})
