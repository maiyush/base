import { right, FIELD_TYPE, FIELD_VALIDATION } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import type { WorkspaceFieldGroupUpdatePayload } from '#features/workspace/field-groups/field-groups.validator'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import DomainEventsService from '#services/domain-events/domain-events.service'
import FieldDataCheckService from '#services/field-data-check/field-data-check.service'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import {
  FIELD_NOW,
  fieldGroup,
  InapplicableRules,
  RecordedEvents,
  seedFieldTable,
} from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldGroupUpdateUseCase from './update.use-case'

/** The data of another module: only the renames are recorded. */
class RecordedRowStorage extends RowMemoryRepository {
  readonly renamed: Array<[string, string, string | undefined]> = []

  override async renameField(
    _table: unknown,
    from: string,
    to: string,
    group?: string,
  ): Promise<void> {
    this.renamed.push([from, to, group])
  }
}

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  rows: RecordedRowStorage
  useCase: WorkspaceFieldGroupUpdateUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const rows = new RecordedRowStorage()
  const date = new DateFake(FIELD_NOW)
  const useCase = configureServiceTest({
    service: WorkspaceFieldGroupUpdateUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(UnitOfWork, new MemoryUnitOfWork()),
      provide(FieldRepository, fields),
      provide(RowRepository, rows),
      provide(FieldDataCheckService, {
        assertFits: async () => right(null),
      }),
      provide(SlugService, new SlugService(date)),
      provide(DomainEventsService, new RecordedEvents()),
      provide(DateContract, date),
      provide(FieldValidationRuleRegistryService, new InapplicableRules()),
    ],
  })
  return { tables, fields, rows, useCase }
}

/** The PUT of the edit screen of a group field, with `changes`. */
function body(
  field: Field,
  changes: Partial<WorkspaceFieldGroupUpdatePayload> = {},
): WorkspaceFieldGroupUpdatePayload {
  return {
    tableSlug: 'clientes',
    slug: field.slug,
    groupSlug: 'itens',
    fieldId: field._id,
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

describe('group > update', () => {
  it('answers 422 INVALID_FIELD_VALIDATION for a rule the type does not take, like the create (F4b-11)', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({
      name: 'Nascimento',
      slug: 'nascimento',
    })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body(sub, {
        validations: [{ rule: FIELD_VALIDATION.IS_CPF, config: {} }],
      }),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'INVALID_FIELD_VALIDATION',
    })
  })

  it('a native field turning eligible shows in the parent list', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({
      slug: 'creator',
      name: 'Criador',
      native: true,
      locked: true,
      showInParentList: false,
    })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body(sub, { name: 'Outro', showInParentList: true }),
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(sub._id)).toMatchObject({
      name: 'Criador',
      showInParentList: true,
      visibleInParentList: true,
    })
  })

  it('renames the field of the group and its data in the group', async () => {
    const { tables, fields, rows, useCase } = setup()
    const sub = FieldFactory.makeField({
      name: 'Quantidade',
      slug: 'quantidade',
    })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body(sub, { name: 'Total', slug: undefined }),
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    expect(await fields.findActiveById(sub._id)).toMatchObject({
      name: 'Total',
      slug: 'total',
    })
    expect(rows.renamed).toEqual([['quantidade', 'total', 'itens']])
  })

  it('answers 403 FIELD_LOCKED before telling which type the group refuses', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField({ locked: true })
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body(sub, { type: FIELD_TYPE.RELATIONSHIP }),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({ status: 403, code: 'FIELD_LOCKED' })
  })

  it('answers 400 FIELD_TYPE_NOT_ALLOWED_IN_GROUP for a type the group refuses', async () => {
    const { tables, fields, useCase } = setup()
    const sub = FieldFactory.makeField()
    const items = fieldGroup('itens', [sub])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body(sub, { type: FIELD_TYPE.EVALUATION }),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
    })
  })
})
