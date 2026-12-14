import {
  right,
  FIELD_TYPE,
  FIELD_VALIDATION,
  FieldPresets,
} from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import type { WorkspaceFieldUpdatePayload } from '#features/workspace/fields/fields.validator'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldDataCheckService from '#services/field-data-check/field-data-check.service'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import SlugService from '#services/slug/slug.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import {
  FIELD_NOW,
  InapplicableRules,
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { materializationMocks } from '#tests/relationship-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldUpdateUseCase from './update.use-case'

const ACTOR = '0000000000000000000000ac'

const LIST_ONLY = FieldPresets.permissions(true, false, false)

type Payload = Parameters<WorkspaceFieldUpdateUseCase['execute']>[0]

/** The data of another module: only the renames are recorded. */
class RecordedRowStorage extends RowMemoryRepository {
  readonly renamed: Array<[string, string]> = []

  override async renameField(
    _table: unknown,
    from: string,
    to: string,
  ): Promise<void> {
    this.renamed.push([from, to])
  }
}

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  events: RecordedEvents
  rows: RecordedRowStorage
  useCase: WorkspaceFieldUpdateUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const events = new RecordedEvents()
  const rows = new RecordedRowStorage()
  const date = new DateFake(FIELD_NOW)
  const useCase = configureServiceTest({
    service: WorkspaceFieldUpdateUseCase,
    mocks: [
      ...materializationMocks(),
      ...tableMocks(tables, fields),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(FieldDataCheckService, {
        assertFits: async () => right(null),
      }),
      provide(RowRepository, rows),
      provide(FieldRepository, fields),
      provide(SlugService, new SlugService(date)),
      provide(TableRepository, tables),
      provide(DomainEventsService, events),
      provide(DateContract, date),
      provide(FieldValidationRuleRegistryService, new InapplicableRules()),
    ],
  })
  return { tables, fields, events, rows, useCase }
}

/** The PUT of the edit screen: the stored configuration, with `changes`. */
function body(
  field: Field,
  changes: Partial<WorkspaceFieldUpdatePayload> = {},
): Payload {
  return {
    tableSlug: 'clientes',
    slug: field.slug,
    _id: field._id,
    actor: actorOf(ACTOR),
    name: field.name,
    type: field.type,
    required: field.required,
    multiple: field.multiple,
    format: field.format,
    validations: [],
    showInFilter: field.showInFilter,
    widthInForm: 50,
    widthInList: 10,
    widthInDetail: 50,
    tip: null,
    htmlContent: null,
    defaultValue: null,
    dropdown: [],
    allowCustomDropdownOptions: false,
    allowCreateRelationshipRecords: false,
    fillWithCurrentUserWhenEmpty: false,
    fillWithCurrentUserGroupsWhenEmpty: false,
    category: [],
    trashed: false,
    ...changes,
  }
}

describe('fields > update', () => {
  it('answers 422 INVALID_FIELD_VALIDATION for a rule the type does not take, like the create (F4b-11)', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      name: 'Nascimento',
      slug: 'nascimento',
    })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])

    const result = await useCase.execute(
      body(field, {
        validations: [{ rule: FIELD_VALIDATION.IS_CPF, config: {} }],
      }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_VALIDATION',
    })
  })

  it('a native field takes only visibility and label; the rest stays', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'creator',
      name: 'Criador',
      native: true,
      locked: true,
    })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])
    const label = { list: 'Autor', filter: null, form: null, detail: null }

    const result = await useCase.execute(
      body(field, { name: 'Outro', label, permissions: LIST_ONLY }),
    )

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(field._id)).toMatchObject({
      name: 'Criador',
      label,
      permissions: LIST_ONLY,
    })
  })

  it('answers 403 NATIVE_FIELD_CANNOT_BE_TRASHED for a native field sent to the trash', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({ native: true, locked: true })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])

    const result = await useCase.execute(body(field, { trashed: true }))

    expect(result.value).toMatchObject({
      status: 403,
      code: 'NATIVE_FIELD_CANNOT_BE_TRASHED',
    })
  })

  it('answers 403 FIELD_LOCKED when a locked field would change its name', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({
      name: 'Status',
      slug: 'status',
      locked: true,
    })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])

    const result = await useCase.execute(body(field, { name: 'Outro' }))

    expect(result.value).toMatchObject({ status: 403, code: 'FIELD_LOCKED' })
    expect((await fields.findActiveById(field._id))?.name).toBe('Status')
  })

  it('renames the field and its data, with the default in the shape of the type', async () => {
    const { tables, fields, rows, useCase } = setup()
    const field = FieldFactory.makeField({
      name: 'Prioridade',
      slug: 'prioridade',
      type: FIELD_TYPE.DROPDOWN,
    })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])

    const result = await useCase.execute(
      body(field, {
        name: 'Urgencia',
        slug: 'urgencia',
        dropdown: [{ id: 'a', label: 'Alta' }],
        defaultValue: 'a',
      }),
    )

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(field._id)).toMatchObject({
      name: 'Urgencia',
      slug: 'urgencia',
      defaultValue: ['a'],
      group: null,
    })
    expect(rows.renamed).toEqual([['prioridade', 'urgencia']])
  })

  it('trashing by the edit keeps what it turned off and announces it', async () => {
    const { tables, fields, events, useCase } = setup()
    const field = FieldFactory.makeField({
      slug: 'status',
      required: true,
      showInFilter: true,
      permissions: LIST_ONLY,
    })
    seedFieldTable(tables, fields, [field, FieldFactory.makeField()])

    const result = await useCase.execute(
      body(field, { trashed: true, permissions: LIST_ONLY }),
    )

    expect(result.isRight()).toBe(true)
    expect(fields.all()[0]).toMatchObject({
      trashed: true,
      trashedAt: FIELD_NOW,
      required: false,
      showInFilter: false,
      trashedConfig: {
        permissions: LIST_ONLY,
        showInFilter: true,
        required: true,
      },
    })
    expect(events.published).toMatchObject([
      { name: 'field.removed', payload: { fieldSlug: 'status' } },
    ])
  })

  it('answers 409 LAST_ACTIVE_FIELD for the last live field sent to the trash', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute(body(field, { trashed: true }))

    expect(result.value).toMatchObject({
      status: 409,
      code: 'LAST_ACTIVE_FIELD',
    })
  })

  it('answers 409 FIELD_ALREADY_EXIST for the slug of another live field', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({ name: 'Cidade', slug: 'cidade' })
    seedFieldTable(tables, fields, [
      field,
      FieldFactory.makeField({ slug: 'estado' }),
    ])

    const result = await useCase.execute(
      body(field, { name: 'Estado', slug: 'estado' }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_ALREADY_EXIST',
    })
  })

  it('answers 409 FIELD_SLUG_IN_TRASH for the slug of a trashed field, like the create', async () => {
    const { tables, fields, useCase } = setup()
    const field = FieldFactory.makeField({ name: 'Cidade', slug: 'cidade' })
    seedFieldTable(tables, fields, [
      field,
      FieldFactory.makeField({ slug: 'estado', trashed: true }),
    ])

    const result = await useCase.execute(
      body(field, { name: 'Estado', slug: 'estado' }),
    )

    expect(result.value).toMatchObject({
      status: 409,
      code: 'FIELD_SLUG_IN_TRASH',
    })
  })

  it('answers 404 FIELD_NOT_FOUND for a field of another table', async () => {
    const { tables, fields, useCase } = setup()
    seedFieldTable(tables, fields, [FieldFactory.makeField()])
    const alien = FieldFactory.makeField()
    fields.seed(alien)

    const result = await useCase.execute(body(alien))

    expect(result.value).toMatchObject({ status: 404, code: 'FIELD_NOT_FOUND' })
  })
})
