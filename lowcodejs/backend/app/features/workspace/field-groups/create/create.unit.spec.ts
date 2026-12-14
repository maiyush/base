import { FIELD_TYPE, FieldPresets } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { WorkspaceFieldGroupCreatePayload } from '#features/workspace/field-groups/field-groups.validator'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { DateFake } from '#services/date/date.fake'
import FieldValidationRuleRegistryService from '#services/field-validation-rule-registry/field-validation-rule-registry.service'
import SlugService from '#services/slug/slug.service'
import { provide } from '#tests/di-fixtures'
import { FIELD_NOW, fieldGroup, seedFieldTable } from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldGroupCreateUseCase from './create.use-case'

function setup(): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldGroupCreateUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceFieldGroupCreateUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(SlugService, new SlugService(new DateFake(FIELD_NOW))),
      provide(FieldValidationRuleRegistryService, {
        firstInapplicable: () => null,
      }),
    ],
  })
  return { tables, fields, useCase }
}

/** The POST of the creation screen of a group field. */
function body(
  changes: Partial<WorkspaceFieldGroupCreatePayload> = {},
): WorkspaceFieldGroupCreatePayload {
  return {
    tableSlug: 'clientes',
    slug: 'clientes',
    groupSlug: 'itens',
    name: 'Quantidade',
    type: FIELD_TYPE.TEXT_SHORT,
    required: false,
    multiple: false,
    format: null,
    validations: [],
    showInFilter: false,
    showInParentList: true,
    widthInForm: 50,
    widthInList: 10,
    widthInDetail: 50,
    tip: null,
    htmlContent: null,
    defaultValue: ['10'],
    dropdown: [],
    allowCustomDropdownOptions: false,
    allowCreateRelationshipRecords: false,
    fillWithCurrentUserWhenEmpty: false,
    fillWithCurrentUserGroupsWhenEmpty: false,
    category: [],
    ...changes,
  }
}

describe('group > create', () => {
  it('opens the field visible in the parent list, with the default of the type', async () => {
    const { tables, fields, useCase } = setup()
    const items = fieldGroup('itens', [])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body({ slug: undefined }),
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    expect(fields.all()[1]).toMatchObject({
      name: 'Quantidade',
      slug: 'quantidade',
      defaultValue: '10',
      visibleInParentList: true,
      group: null,
    })
  })

  it('opens the subfield visible in the three contexts when the body has no permissions', async () => {
    const { tables, fields, useCase } = setup()
    const items = fieldGroup('itens', [])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body({ slug: undefined }),
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    expect(fields.all()[1]?.permissions).toEqual(
      FieldPresets.permissions(true, true, true),
    )
  })

  it('answers 400 FIELD_TYPE_NOT_ALLOWED_IN_GROUP for a relationship', async () => {
    const { tables, fields, useCase } = setup()
    const items = fieldGroup('itens', [])
    seedFieldTable(tables, fields, [items.field], { groups: [items.group] })

    const result = await useCase.execute({
      ...body({ type: FIELD_TYPE.RELATIONSHIP }),
      locale: 'pt-BR',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'FIELD_TYPE_NOT_ALLOWED_IN_GROUP',
    })
    expect(fields.all()).toHaveLength(1)
  })

  it('answers 403 GROUP_IS_TRASHED when the group field is in the trash', async () => {
    const { tables, fields, useCase } = setup()
    const items = fieldGroup('itens', [])
    const trashedGroup = { ...items.field, trashed: true, trashedAt: FIELD_NOW }
    seedFieldTable(tables, fields, [trashedGroup], { groups: [items.group] })

    const result = await useCase.execute({ ...body(), locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'GROUP_IS_TRASHED',
    })
  })
})
