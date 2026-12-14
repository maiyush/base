import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

import type { ConditionalFieldsConfig } from './conditional-fields.types'
import ConditionalFieldsConfigMongoRepository from './repositories/conditional-fields-config/conditional-fields-config.mongo.repository'
import type { ConditionalFieldsConfigRepository } from './repositories/conditional-fields-config/conditional-fields-config.repository'

/**
 * The plugin did not subscribe to `field.removed`. A field deleted, trashed or taken out of
 * a group left the table and the config kept citing its id: the rule
 * started pointing to nothing, and `update-config` (which refuses a non-existent
 * target) locked the edit screen on an error the operator did not cause.
 */
describe('E2E Conditional Fields — removed field', () => {
  const configService = getInstanceByToken<ConditionalFieldsConfigRepository>(
    ConditionalFieldsConfigMongoRepository,
  )

  beforeEach(async () => {
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await TenantScope.runUnfilteredAcrossWorkspaces(async () => {
      await stores.conditionalFieldsConfigs.collection().deleteMany({})
    })
  })

  async function readConfig(tableId: string): Promise<ConditionalFieldsConfig> {
    return TenantScope.runInInstallationScope(() =>
      configService.findByTable(tableId, 'formulario'),
    )
  }

  /** A table with origin and target, and a rule binding the two. */
  async function seedForm(owner: string): Promise<{
    tableId: string
    tableSlug: string
    origemId: string
    alvoId: string
  }> {
    const { table, fields } = await seedTable({
      owner,
      slug: 'formulario',
      name: 'Formulário',
      fields: [
        fieldPayload({ name: 'Origem', slug: 'origem' }),
        fieldPayload({ name: 'Alvo', slug: 'alvo' }),
      ],
    })

    const origemId = itemAt(fields, 0)._id.toString()
    const alvoId = itemAt(fields, 1)._id.toString()

    await TenantScope.runInInstallationScope(() =>
      configService.save({
        tableId: table._id.toString(),
        tableSlug: 'formulario',
        rules: [
          {
            id: 'regra',
            sourceFieldId: origemId,
            sourceFieldSlug: 'origem',
            sourceValue: 'sim',
            showFieldIds: [alvoId],
            hideFieldIds: [],
          },
        ],
      }),
    )

    return {
      tableId: table._id.toString(),
      tableSlug: table.slug,
      origemId,
      alvoId,
    }
  }

  it('a target field in the trash leaves the rule targets', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { tableId, tableSlug, alvoId } = await seedForm(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${tableSlug}/fields/${alvoId}/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)

    const config = await readConfig(tableId)
    expect(config.rules).toHaveLength(1)
    expect(config.rules[0]?.showFieldIds).toEqual([])
  })

  it('a controlling field in the trash takes the whole rule', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { tableId, tableSlug, origemId } = await seedForm(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${tableSlug}/fields/${origemId}/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)

    const config = await readConfig(tableId)
    expect(config.rules).toEqual([])
  })

  it('a non-existent field does not touch the config', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { tableId, tableSlug, alvoId } = await seedForm(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${tableSlug}/fields/6ab4faa34036f5a58659d999/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)

    const config = await readConfig(tableId)
    expect(config.rules).toHaveLength(1)
    expect(config.rules[0]?.showFieldIds).toEqual([alvoId])
  })

  it('a field of another table does not touch the config of this one', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { tableId, alvoId } = await seedForm(user._id)

    const other = await seedTable({
      owner: user._id,
      slug: 'outro-formulario',
      name: 'Outro',
      fields: [fieldPayload({ name: 'Solto', slug: 'solto' })],
    })

    const response = await supertest(kernel.server)
      .patch(
        `/tables/${other.table.slug}/fields/${itemAt(other.fields, 0)._id}/archive`,
      )
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(200)

    const config = await readConfig(tableId)
    expect(config.rules).toHaveLength(1)
    expect(config.rules[0]?.showFieldIds).toEqual([alvoId])
  })
})
