import { FIELD_TYPE } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import I18nService from '#services/i18n/i18n.service'
import RowService from '#services/row/row.service'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { dropDynamicCollections } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowRepository,
  seedTable,
} from '#tests/table-seed-fixtures'

import RowAccessProvisionerService from './row-access-provisioner.service'
import type { RowAccessSettings } from './settings-schema'

// The sentence in the base language: the spec checks the `code`, and the message comes out translated.
const t = getInstanceByToken(I18nService).translator('pt-BR')

const SETTINGS: RowAccessSettings = {
  visibility: {
    enabled: true,
    fieldSlug: 'visibilidade',
    values: ['PUBLIC', 'CONFIDENTIAL'],
    groupMatrix: {
      PUBLIC: ['grupo-qualquer'],
      CONFIDENTIAL: ['grupo-sigilosos'],
    },
    defaultValue: 'PUBLIC',
  },
  fieldVisibility: { enabled: false, fieldSlug: '' },
  creatorBypass: { enabled: false },
  dateWindow: { mode: 'off' },
}

/**
 * `provision` creates the visibility field, rewrites `_schema` and backfills
 * the rows that do not have it yet. The backfill ran with the table doc
 * from **before** the update: the store built that way did not know the
 * new slug, and the `$set` was discarded by `strict` — silence in Mongo,
 * error in Postgres. A table with rows bound to the plugin ended up without the
 * field, and the guard denied everything.
 */
describe('E2E row-access > provision backfills the existing rows', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await dropDynamicCollections(['produtos-guardados'])
  })

  it('every row prior to the binding is born with the default visibility value', async () => {
    const { user } = await createAuthenticatedUser()
    const { table, fields } = await seedTable({
      owner: user._id,
      slug: 'produtos-guardados',
      name: 'Produtos guardados',
      fields: [
        fieldPayload({
          name: 'Nome',
          slug: 'nome',
          type: FIELD_TYPE.TEXT_SHORT,
        }),
      ],
    })
    const entity = {
      ...stores.tables.entity(table),
      fields: fields.map((field) => stores.fields.entity(field)),
    }
    await rowRepository().sync(entity)

    const rows = getInstanceByToken<RowService>(RowService)
    await TenantScope.runInInstallationScope(async () => {
      await rows.create({ table: entity, data: { nome: 'A' } })
      await rows.create({ table: entity, data: { nome: 'B' } })
    })

    const provisioner = getInstanceByToken<RowAccessProvisionerService>(
      RowAccessProvisionerService,
    )
    const result = await TenantScope.runInInstallationScope(() =>
      provisioner.provision(t, entity, SETTINGS),
    )
    expect(result.isRight()).toBe(true)

    const stored = await TenantScope.runInInstallationScope(async () => {
      const updated = await stores.tables.read({ _id: table._id })
      if (!updated) throw new Error('tabela sumiu')
      return rows.findMany({ table: updated, skip: 0, limit: 10 })
    })

    expect(stored).toHaveLength(2)
    for (const row of stored) {
      const { visibilidade }: Record<string, unknown> = row
      expect(visibilidade).toEqual(['PUBLIC'])
    }
  })
})
