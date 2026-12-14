import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedTable } from '#tests/table-fixtures'

import CascadeDropdownParentOptionsListUseCase from './list.use-case'

const CONFIG: CascadeDropdownConfig = {
  targetTableSlug: 'pedidos',
  targetFieldId: 'campo-cidade',
  targetFieldSlug: 'cidade',
  sourceTableId: 'tabela-cidades',
  sourceTableSlug: 'cidades',
  parentFieldId: 'campo-estado',
  parentFieldSlug: 'estado',
  childFieldId: 'campo-uf',
  childFieldSlug: 'uf',
  enabled: true,
  parentWidth: 50,
  childWidth: 50,
  filters: [],
}

const PAYLOAD = {
  sourceTableSlug: 'cidades',
  targetTableSlug: 'pedidos',
  targetFieldId: 'campo-cidade',
  actor: actorOf('actor-1'),
}

/**
 * The query service answers what the config, the field lookup and the
 * projection say; the reading of the rows is not reached by these branches.
 */
function setup(
  config: CascadeDropdownConfig | null,
  hidden: ReadonlyArray<string> = [],
): {
  readonly tables: TableMemoryRepository
  readonly useCase: CascadeDropdownParentOptionsListUseCase
} {
  const tables = new TableMemoryRepository()
  return {
    tables,
    useCase: configureServiceTest({
      service: CascadeDropdownParentOptionsListUseCase,
      mocks: [
        provide(TableRepository, tables),
        provide(RowRepository, new RowMemoryRepository()),
        provide(RowAccessGuardService, {}),
        provide(CascadeDropdownQueryService, {
          findUsableConfig: async (): Promise<CascadeDropdownConfig | null> =>
            config,
          findFieldByIdOrSlug: (
            fields: Field[],
            _id: string,
            slug: string,
          ): Field | undefined => fields.find((field) => field.slug === slug),
          hiddenSlugsFor: async (): Promise<Set<string>> => new Set(hidden),
        }),
      ],
    }),
  }
}

describe('cascade-dropdown > parent-options > list', () => {
  it('answers no option when the field has no config, or it is off', async () => {
    const none = await setup(null).useCase.execute(PAYLOAD)
    const off = await setup({ ...CONFIG, enabled: false }).useCase.execute(
      PAYLOAD,
    )

    expect(none.value).toEqual([])
    expect(off.value).toEqual([])
  })

  it('answers 400 SOURCE_TABLE_MISMATCH for a source the config does not name', async () => {
    const { useCase } = setup(CONFIG)

    const result = await useCase.execute({
      ...PAYLOAD,
      sourceTableSlug: 'outra',
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'SOURCE_TABLE_MISMATCH',
    })
  })

  it('answers 404 SOURCE_TABLE_NOT_FOUND when the source table is gone', async () => {
    const { useCase } = setup(CONFIG)

    const result = await useCase.execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 404,
      code: 'SOURCE_TABLE_NOT_FOUND',
    })
  })

  it('answers no option when the child field is hidden from the actor', async () => {
    const { tables, useCase } = setup(CONFIG, ['uf'])
    seedTable(tables, {
      slug: 'cidades',
      fields: [FieldFactory.makeField({ slug: 'uf' })],
    })

    const result = await useCase.execute(PAYLOAD)

    expect(result.value).toEqual([])
  })
})
