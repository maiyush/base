import type { Field } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import CascadeDropdownQueryService from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown-query.service'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { CascadeDropdownConfigMemoryRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.memory.repository'
import { CascadeDropdownConfigRepository } from '#extensions/forms/plugins/cascade-dropdown/repositories/cascade-dropdown-config/cascade-dropdown-config.repository'
import { RowRepository } from '#repositories/row/row.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { DateContract } from '#services/date/date.contract'
import FieldVisibilityService from '#services/field-visibility/field-visibility.service'
import PermissionService from '#services/permission/permission.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import RowQueryService from '#services/row-query/row-query.service'
import { provide } from '#tests/di-fixtures'

import CascadeDropdownConfigShowUseCase from './show.use-case'

const ESTADOS = { _id: 'tbl-estados', slug: 'estados' }
const CIDADES = TableFactory.makeTable({ _id: 'tbl-cidades', slug: 'cidades' })

function relationTo(
  table: { _id: string; slug: string },
  slug: string,
  overrides: Partial<Field> = {},
): Field {
  return FieldFactory.makeRelationshipField(
    { table, field: { _id: `${slug}-label`, slug: 'nome' }, order: 'asc' },
    { _id: `fld-${slug}`, slug, ...overrides },
  )
}

const CHILD = relationTo(ESTADOS, 'estado')

function configOf(target: Field, parent: Field): CascadeDropdownConfig {
  return {
    targetTableSlug: 'pedidos',
    targetFieldId: target._id,
    targetFieldSlug: target.slug,
    sourceTableId: CIDADES._id,
    sourceTableSlug: CIDADES.slug,
    parentFieldId: parent._id,
    parentFieldSlug: parent.slug,
    childFieldId: CHILD._id,
    childFieldSlug: CHILD.slug,
    enabled: true,
    parentWidth: 50,
    childWidth: 50,
    filters: [],
  }
}

/**
 * The real query service over the memory repositories: `findUsableConfig`
 * only reads the config and the two tables, so the other collaborators are
 * empty doubles nobody reaches.
 */
function setup(
  configs: CascadeDropdownConfigRepository,
  tables: TableMemoryRepository,
): CascadeDropdownConfigShowUseCase {
  const query = configureServiceTest({
    service: CascadeDropdownQueryService,
    mocks: [
      provide(CascadeDropdownConfigRepository, configs),
      provide(TableRepository, tables),
      provide(RowRepository, {}),
      provide(RowQueryService, {}),
      provide(DateContract, {}),
      provide(PermissionService, {}),
      provide(RowAccessGuardService, {}),
      provide(FieldVisibilityService, {}),
    ],
  })
  return configureServiceTest({
    service: CascadeDropdownConfigShowUseCase,
    mocks: [provide(CascadeDropdownQueryService, query)],
  })
}

async function seeded(target: Field): Promise<{
  readonly configs: CascadeDropdownConfigMemoryRepository
  readonly tables: TableMemoryRepository
  readonly config: CascadeDropdownConfig
}> {
  const parent = relationTo(ESTADOS, 'estado-pedido')
  const tables = new TableMemoryRepository()
  tables.seed(
    TableFactory.makeTable({
      _id: 'tbl-pedidos',
      slug: 'pedidos',
      fields: [target, parent],
    }),
  )
  tables.seed({ ...CIDADES, fields: [CHILD] })
  const configs = new CascadeDropdownConfigMemoryRepository()
  const config = await configs.save(configOf(target, parent))
  return { configs, tables, config }
}

const PAYLOAD = { targetTableSlug: 'pedidos', locale: 'pt-BR' } as const

describe('cascade-dropdown > config > show', () => {
  it('answers the saved config when the three fields are still usable', async () => {
    const target = relationTo(CIDADES, 'cidade')
    const { configs, tables, config } = await seeded(target)

    const result = await setup(configs, tables).execute({
      ...PAYLOAD,
      targetFieldId: target._id,
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toEqual(config)
  })

  it('answers null when the target field has no config', async () => {
    const result = await setup(
      new CascadeDropdownConfigMemoryRepository(),
      new TableMemoryRepository(),
    ).execute({ ...PAYLOAD, targetFieldId: 'fld-sem-config' })

    expect(result.isRight()).toBe(true)
    expect(result.value).toBeNull()
  })

  it('answers null when the target field went to the trash', async () => {
    const target = relationTo(CIDADES, 'cidade', { trashed: true })
    const { configs, tables } = await seeded(target)

    const result = await setup(configs, tables).execute({
      ...PAYLOAD,
      targetFieldId: target._id,
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toBeNull()
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const failing = new (class extends CascadeDropdownConfigMemoryRepository {
      override findByTarget(): Promise<never> {
        return Promise.reject(new Error('mongo down'))
      }
    })()

    const result = await setup(failing, new TableMemoryRepository()).execute({
      ...PAYLOAD,
      targetFieldId: 'f',
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'CASCADE_DROPDOWN_GET_CONFIG_ERROR',
    })
  })
})
