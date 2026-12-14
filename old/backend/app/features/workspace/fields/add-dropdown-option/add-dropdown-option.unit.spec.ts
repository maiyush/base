import { left, right, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import HTTPException from '#exceptions/http.exception'
import { FieldMemoryRepository } from '#repositories/field/field.memory.repository'
import { FieldRepository } from '#repositories/field/field.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedFieldTable } from '#tests/field-fixtures'
import { tableMocks } from '#tests/table-fixtures'

import WorkspaceFieldAddDropdownOptionUseCase from './add-dropdown-option.use-case'

const ACTOR = '0000000000000000000000ac'

function setup(writesRows = true): {
  tables: TableMemoryRepository
  fields: FieldMemoryRepository
  useCase: WorkspaceFieldAddDropdownOptionUseCase
} {
  const tables = new TableMemoryRepository()
  const fields = new FieldMemoryRepository()
  const useCase = configureServiceTest({
    service: WorkspaceFieldAddDropdownOptionUseCase,
    mocks: [
      ...tableMocks(tables, fields),
      provide(FieldRepository, fields),
      provide(PermissionService, {
        accessToTableId: async () => {
          if (writesRows) return right(null)
          return left(
            HTTPException.Forbidden(
              'http.insufficient_permissions',
              'FORBIDDEN',
            ),
          )
        },
      }),
    ],
  })
  return { tables, fields, useCase }
}

function dropdown(overrides: Partial<Field> = {}): Field {
  return FieldFactory.makeField({
    type: FIELD_TYPE.DROPDOWN,
    allowCustomDropdownOptions: true,
    dropdown: [{ id: 'a', label: 'Alta', color: null }],
    ...overrides,
  })
}

describe('fields > add-dropdown-option', () => {
  it('adds the option at the end for who writes rows', async () => {
    const { tables, fields, useCase } = setup()
    const field = dropdown()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      slug: 'clientes',
      _id: field._id,
      id: 'b',
      label: 'Baixa',
      actor: actorOf(ACTOR),
    })

    expect(result.isRight() && result.value.option).toEqual({
      id: 'b',
      label: 'Baixa',
      color: null,
    })
    expect(
      (await fields.findActiveById(field._id))?.dropdown.map((o) => o.id),
    ).toEqual(['a', 'b'])
  })

  it('answers 403 CUSTOM_DROPDOWN_OPTIONS_DISABLED when the field does not take them', async () => {
    const { tables, fields, useCase } = setup()
    const field = dropdown({ allowCustomDropdownOptions: false })
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      slug: 'clientes',
      _id: field._id,
      label: 'Baixa',
      actor: actorOf(ACTOR),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'CUSTOM_DROPDOWN_OPTIONS_DISABLED',
    })
  })

  it('answers 403 FORBIDDEN for who does not write rows', async () => {
    const { tables, fields, useCase } = setup(false)
    const field = dropdown()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      slug: 'clientes',
      _id: field._id,
      label: 'Baixa',
      actor: actorOf(ACTOR),
    })

    expect(result.value).toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('answers 409 DROPDOWN_OPTION_ALREADY_EXISTS for a label taken without case', async () => {
    const { tables, fields, useCase } = setup()
    const field = dropdown()
    seedFieldTable(tables, fields, [field])

    const result = await useCase.execute({
      slug: 'clientes',
      _id: field._id,
      label: ' alta',
      actor: actorOf(ACTOR),
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'DROPDOWN_OPTION_ALREADY_EXISTS',
      errors: { label: 'Opção já existe no dropdown' },
    })
    expect((await fields.findActiveById(field._id))?.dropdown).toHaveLength(1)
  })
})
