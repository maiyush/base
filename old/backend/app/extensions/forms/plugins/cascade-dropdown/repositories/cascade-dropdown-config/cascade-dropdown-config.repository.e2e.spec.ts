import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { CascadeDropdownConfig } from '#extensions/forms/plugins/cascade-dropdown/cascade-dropdown.types'
import { stores } from '#tests/stores-fixtures'

import { CascadeDropdownConfigMemoryRepository } from './cascade-dropdown-config.memory.repository'
import CascadeDropdownConfigMongoRepository from './cascade-dropdown-config.mongo.repository'
import type { CascadeDropdownConfigRepository } from './cascade-dropdown-config.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): CascadeDropdownConfigRepository =>
    getInstanceByToken<CascadeDropdownConfigRepository>(
      CascadeDropdownConfigMongoRepository,
    ),
  memory: (): CascadeDropdownConfigRepository =>
    new CascadeDropdownConfigMemoryRepository(),
} satisfies Record<string, () => CascadeDropdownConfigRepository>

function config(
  targetFieldId: string,
  overrides: Partial<CascadeDropdownConfig> = {},
): CascadeDropdownConfig {
  return {
    targetTableSlug: 'pedidos',
    targetFieldId,
    targetFieldSlug: `campo-${targetFieldId}`,
    sourceTableId: 'tabela-cidades',
    sourceTableSlug: 'cidades',
    parentFieldId: 'estado',
    parentFieldSlug: 'estado',
    childFieldId: 'cidade',
    childFieldSlug: 'cidade',
    enabled: true,
    parentWidth: 30,
    childWidth: 70,
    filters: [],
    ...overrides,
  }
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'CascadeDropdownConfigRepository (%s)',
  (_name, make) => {
    let configs: CascadeDropdownConfigRepository

    beforeEach(async () => {
      await stores.cascadeDropdownConfigs.collection().deleteMany({})
      configs = make()
    })

    function inPlane<T>(callback: () => Promise<T>): Promise<T> {
      return TenantScope.runInInstallationScope(callback)
    }

    it('answers null for a field without config', async () => {
      expect(await inPlane(() => configs.findByTarget('pedidos', 'f1'))).toBe(
        null,
      )
    })

    it('save then findByTarget, by the field id even after a rename', async () => {
      await inPlane(() => configs.save(config('f1')))
      const saved = await inPlane(() =>
        configs.save(
          config('f1', { targetTableSlug: 'vendas', childWidth: 50 }),
        ),
      )

      expect(saved).toMatchObject({ targetTableSlug: 'vendas', childWidth: 50 })
      expect(
        await inPlane(() => configs.findByTarget('pedidos', 'f1')),
      ).toMatchObject({ targetFieldId: 'f1', targetTableSlug: 'vendas' })
    })

    it('deleteForField takes the configs that point to the field on any side', async () => {
      await inPlane(async () => {
        await configs.save(config('target'))
        await configs.save(config('parent', { parentFieldId: 'gone' }))
        await configs.save(config('child', { childFieldSlug: 'gone-slug' }))
        await configs.save(
          config('filter', {
            filters: [
              {
                id: 'x',
                fieldId: 'gone',
                fieldSlug: 'other',
                fieldType: 'TEXT_SHORT',
                operator: 'equals',
                value: 'a',
                values: [],
                dateStart: null,
                dateEnd: null,
              },
            ],
          }),
        )
        await configs.save(config('kept'))
      })

      const byTarget = await inPlane(() =>
        configs.deleteForField({ tableSlug: 'pedidos', fieldId: 'target' }),
      )
      const byParent = await inPlane(() =>
        configs.deleteForField({ tableSlug: 'pedidos', fieldId: 'gone' }),
      )
      const bySourceSide = await inPlane(() =>
        configs.deleteForField({
          tableSlug: 'cidades',
          fieldId: 'gone',
          fieldSlug: 'gone-slug',
        }),
      )

      expect([byTarget, byParent, bySourceSide]).toEqual([1, 1, 2])
      expect(
        await inPlane(() => configs.findByTarget('pedidos', 'kept')),
      ).not.toBe(null)
    })

    it('deleteForTable takes the configs of either side', async () => {
      await inPlane(async () => {
        await configs.save(config('a'))
        await configs.save(
          config('b', { targetTableSlug: 'outra', sourceTableSlug: 'pedidos' }),
        )
        await configs.save(
          config('c', { targetTableSlug: 'outra', sourceTableSlug: 'outra' }),
        )
      })

      expect(await inPlane(() => configs.deleteForTable('pedidos'))).toBe(2)
      expect(await inPlane(() => configs.findByTarget('outra', 'c'))).not.toBe(
        null,
      )
    })
  },
)
