import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { createIsolatedPair } from '#tests/auth-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'

import type { ConditionalFieldRule } from './conditional-fields.types'
import ConditionalFieldsConfigMongoRepository from './repositories/conditional-fields-config/conditional-fields-config.mongo.repository'
import type { ConditionalFieldsConfigRepository } from './repositories/conditional-fields-config/conditional-fields-config.repository'

/**
 * Isolation of the conditional fields config between environments.
 *
 * The config was global to the installation, with a `tableId` unique for the whole of it: one
 * row per table decided over all customers at once. It is enough for a
 * cloned table to carry the same identifier for the second environment to lose
 * the config — and the saved rules carry the id and slug of the customer's fields.
 *
 * The exercise is through the service because the route resolves the table through
 * `TableAccessMiddleware`, which already cuts by plane: building two tables to
 * reach a repeated `tableId` would hide what the spec measures. The plane comes from the
 * same `runWithWorkspaceScope` the kernel pins on the request.
 */
describe('E2E Conditional Fields Config Isolation', () => {
  const service = getInstanceByToken<ConditionalFieldsConfigRepository>(
    ConditionalFieldsConfigMongoRepository,
  )

  const TABLE_ID = '64f0000000000000000000aa'
  const TABLE_SLUG = 'clientes'

  function ruleFor(label: string): ConditionalFieldRule {
    return {
      id: `regra-${label}`,
      label,
      sourceFieldId: '64f0000000000000000000bb',
      sourceFieldSlug: 'tipo',
      sourceValue: label,
      showFieldIds: ['64f0000000000000000000cc'],
      hideFieldIds: [],
    }
  }

  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
      await stores.conditionalFieldsConfigs.collection().deleteMany({})
    })
  })

  it('the rules of one environment are not returned in the other', async () => {
    const { alpha, beta } = await createIsolatedPair('conditional', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save({
        tableId: TABLE_ID,
        tableSlug: TABLE_SLUG,
        rules: [ruleFor('alpha')],
      }),
    )

    const fromBeta = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () => service.findByTable(TABLE_ID, TABLE_SLUG),
    )

    expect(fromBeta.rules).toHaveLength(0)
  })

  it('two environments keep rules for the same tableId', async () => {
    const { alpha, beta } = await createIsolatedPair('conditional', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save({
        tableId: TABLE_ID,
        tableSlug: TABLE_SLUG,
        rules: [ruleFor('alpha')],
      }),
    )

    // With a `tableId` unique for the whole installation this died with E11000.
    await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      service.save({
        tableId: TABLE_ID,
        tableSlug: TABLE_SLUG,
        rules: [ruleFor('beta')],
      }),
    )

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.findByTable(TABLE_ID, TABLE_SLUG),
    )

    expect(fromAlpha.rules).toHaveLength(1)
    expect(itemAt(fromAlpha.rules, 0).label).toBe('alpha')

    const stored = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.conditionalFieldsConfigs
        .collection()
        .find({ tableId: TABLE_ID })
        .toArray(),
    )

    expect(stored).toHaveLength(2)
  })
})
