import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { createIsolatedPair } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import type { CascadeDropdownConfig } from './cascade-dropdown.types'
import CascadeDropdownConfigMongoRepository from './repositories/cascade-dropdown-config/cascade-dropdown-config.mongo.repository'
import type { CascadeDropdownConfigRepository } from './repositories/cascade-dropdown-config/cascade-dropdown-config.repository'

/**
 * Isolation of the cascading dropdown config between environments.
 *
 * The config was global to the installation and the unique key was
 * `(targetTableSlug, targetFieldId)`, without the environment. Two consequences, and the
 * spec covers both: environment B read A's config, and the two **could not**
 * have a config for a table with the same slug — which is the common case, since
 * a new environment can be born by cloning another one's structure.
 *
 * The exercise is through the service, and not through the route. `GET .../config` goes through
 * `findUsableConfig`, which discards the config when the three fields do not exist
 * as a `RELATIONSHIP` pointing to the same table: building that through the
 * endpoints in two environments would hide what the spec measures behind thirty
 * lines of fixture, and the `null` of the other config would come for the wrong reason. The
 * plane comes from the same `runWithWorkspaceScope` the kernel pins on the request.
 */
describe('E2E Cascade Dropdown Config Isolation', () => {
  const service = getInstanceByToken<CascadeDropdownConfigRepository>(
    CascadeDropdownConfigMongoRepository,
  )

  const TARGET_TABLE = 'clientes'
  const TARGET_FIELD = '64f0000000000000000000aa'

  function configFor(source: string): CascadeDropdownConfig {
    return {
      targetTableSlug: TARGET_TABLE,
      targetFieldId: TARGET_FIELD,
      targetFieldSlug: 'cidade',
      sourceTableId: '64f0000000000000000000bb',
      sourceTableSlug: source,
      parentFieldId: '64f0000000000000000000cc',
      parentFieldSlug: 'estado',
      childFieldId: '64f0000000000000000000dd',
      childFieldSlug: 'estado-da-cidade',
      enabled: true,
      parentWidth: 30,
      childWidth: 70,
      filters: [],
    }
  }

  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.workspaceMembers.collection().deleteMany({})
    await stores.workspaces.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.userGroups.collection().deleteMany({})
      await stores.cascadeDropdownConfigs.collection().deleteMany({})
    })
  })

  it('a config saved in one environment is not found in the other', async () => {
    const { alpha, beta } = await createIsolatedPair('cascade', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save(configFor('cidades-de-alpha')),
    )

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )
    expect(fromAlpha?.sourceTableSlug).toBe('cidades-de-alpha')

    const fromBeta = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )
    expect(fromBeta).toBeNull()
  })

  it('two environments configure the same field of a table with the same slug', async () => {
    const { alpha, beta } = await createIsolatedPair('cascade', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save(configFor('cidades-de-alpha')),
    )

    // With the unique key without the environment this died with E11000: the second
    // environment could not have a config for the same table.
    await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      service.save(configFor('cidades-de-beta')),
    )

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )
    const fromBeta = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )

    expect(fromAlpha?.sourceTableSlug).toBe('cidades-de-alpha')
    expect(fromBeta?.sourceTableSlug).toBe('cidades-de-beta')
  })

  it('the upsert of one environment does not overwrite the config of the other', async () => {
    const { alpha, beta } = await createIsolatedPair('cascade', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save(configFor('cidades-de-alpha')),
    )
    await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      service.save({ ...configFor('cidades-de-beta'), enabled: false }),
    )

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )

    expect(fromAlpha?.enabled).toBe(true)

    const stored = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.cascadeDropdownConfigs
        .collection()
        .find({ targetTableSlug: TARGET_TABLE })
        .toArray(),
    )

    expect(stored).toHaveLength(2)
  })

  it('the field removal of one environment does not delete the config of the other', async () => {
    const { alpha, beta } = await createIsolatedPair('cascade', [])

    await TenantScope.runWithWorkspaceScope(alpha.workspace, () =>
      service.save(configFor('cidades-de-alpha')),
    )
    await TenantScope.runWithWorkspaceScope(beta.workspace, () =>
      service.save(configFor('cidades-de-beta')),
    )

    const removed = await TenantScope.runWithWorkspaceScope(
      beta.workspace,
      () => service.deleteForTable(TARGET_TABLE),
    )

    expect(removed).toBe(1)

    const fromAlpha = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => service.findByTarget(TARGET_TABLE, TARGET_FIELD),
    )

    expect(fromAlpha).not.toBeNull()
  })
})
