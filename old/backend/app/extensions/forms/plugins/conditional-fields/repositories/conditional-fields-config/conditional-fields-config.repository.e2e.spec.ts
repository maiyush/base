import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import type { ConditionalFieldRule } from '#extensions/forms/plugins/conditional-fields/conditional-fields.types'
import { stores } from '#tests/stores-fixtures'

import { ConditionalFieldsConfigMemoryRepository } from './conditional-fields-config.memory.repository'
import ConditionalFieldsConfigMongoRepository from './conditional-fields-config.mongo.repository'
import type { ConditionalFieldsConfigRepository } from './conditional-fields-config.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): ConditionalFieldsConfigRepository =>
    getInstanceByToken<ConditionalFieldsConfigRepository>(
      ConditionalFieldsConfigMongoRepository,
    ),
  memory: (): ConditionalFieldsConfigRepository =>
    new ConditionalFieldsConfigMemoryRepository(),
} satisfies Record<string, () => ConditionalFieldsConfigRepository>

const TABLE_ID = '64f0000000000000000000aa'
const OTHER_TABLE_ID = '64f0000000000000000000ab'
const SOURCE = '64f0000000000000000000bb'
const TARGET = '64f0000000000000000000cc'
const KEPT = '64f0000000000000000000dd'

function rule(
  id: string,
  sourceFieldId: string,
  showFieldIds: string[],
): ConditionalFieldRule {
  return {
    id,
    sourceFieldId,
    sourceFieldSlug: 'tipo',
    sourceValue: 'a',
    showFieldIds,
    hideFieldIds: [],
  }
}

describe.each(Object.entries(IMPLEMENTATIONS))(
  'ConditionalFieldsConfigRepository (%s)',
  (_name, make) => {
    let configs: ConditionalFieldsConfigRepository

    beforeEach(async () => {
      await stores.conditionalFieldsConfigs.collection().deleteMany({})
      configs = make()
    })

    it('answers an empty config for a table without one', async () => {
      expect(
        await TenantScope.runInInstallationScope(() =>
          configs.findByTable(TABLE_ID, 'clientes'),
        ),
      ).toEqual({ tableId: TABLE_ID, tableSlug: 'clientes', rules: [] })
    })

    it('save then findByTable returns the rules; a second save replaces them', async () => {
      await TenantScope.runInInstallationScope(() =>
        configs.save({
          tableId: TABLE_ID,
          tableSlug: 'clientes',
          rules: [rule('r1', SOURCE, [TARGET])],
        }),
      )
      const saved = await TenantScope.runInInstallationScope(() =>
        configs.save({
          tableId: TABLE_ID,
          tableSlug: 'clientes',
          rules: [rule('r2', SOURCE, [KEPT])],
        }),
      )

      expect(saved).toMatchObject({
        tableId: TABLE_ID,
        tableSlug: 'clientes',
        rules: [rule('r2', SOURCE, [KEPT])],
      })
      expect(
        await TenantScope.runInInstallationScope(() =>
          configs.findByTable(TABLE_ID, 'clientes'),
        ),
      ).toMatchObject({ rules: [rule('r2', SOURCE, [KEPT])] })
    })

    it('forgetField drops the rule from the field and the field from the targets', async () => {
      await TenantScope.runInInstallationScope(() =>
        configs.save({
          tableId: TABLE_ID,
          tableSlug: 'clientes',
          rules: [
            rule('from-target', TARGET, [KEPT]),
            rule('to-target', SOURCE, [TARGET, KEPT]),
          ],
        }),
      )

      const changed = await TenantScope.runInInstallationScope(() =>
        configs.forgetField({ tableSlug: 'clientes', fieldId: TARGET }),
      )
      const again = await TenantScope.runInInstallationScope(() =>
        configs.forgetField({ tableSlug: 'clientes', fieldId: TARGET }),
      )

      expect(changed).toBe(1)
      expect(again).toBe(0)
      expect(
        await TenantScope.runInInstallationScope(() =>
          configs.findByTable(TABLE_ID, 'clientes'),
        ),
      ).toMatchObject({ rules: [rule('to-target', SOURCE, [KEPT])] })
    })

    it('deleteForTable removes only that table', async () => {
      await TenantScope.runInInstallationScope(async () => {
        await configs.save({
          tableId: TABLE_ID,
          tableSlug: 'clientes',
          rules: [rule('r1', SOURCE, [TARGET])],
        })
        await configs.save({
          tableId: OTHER_TABLE_ID,
          tableSlug: 'pedidos',
          rules: [rule('r2', SOURCE, [TARGET])],
        })
      })

      const deleted = await TenantScope.runInInstallationScope(() =>
        configs.deleteForTable('clientes'),
      )

      expect(deleted).toBe(1)
      expect(
        await TenantScope.runInInstallationScope(() =>
          configs.findByTable(TABLE_ID, 'clientes'),
        ),
      ).toMatchObject({ rules: [] })
      expect(
        await TenantScope.runInInstallationScope(() =>
          configs.findByTable(OTHER_TABLE_ID, 'pedidos'),
        ),
      ).toMatchObject({ rules: [rule('r2', SOURCE, [TARGET])] })
    })
  },
)
