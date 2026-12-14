import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createOutsider,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addGroupField, provisionGroupTable } from '#tests/table-api-fixtures'
import { seedGroupTable } from '#tests/table-seed-fixtures'

const base = '/tables/pedidos/groups/itens/fields'

describe('E2E Group Field Send To Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/groups/:groupSlug/fields/:fieldId/archive', () => {
    it('sends the field to the trash and keeps the path in the group _schema', async () => {
      const { cookies, table, inner } = await seedGroupTable('pedidos')
      const fieldId = itemAt(inner, 0)._id

      const response = await supertest(kernel.server)
        .post(`${base}/${fieldId}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        (await stores.fields.collection().findOne({ _id: fieldId }))?.trashed,
      ).toBe(true)
      // The schema-builder does not filter the trash: the items' data stays
      // readable and comes back with the restore.
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.groups[0]._schema).toHaveProperty('descricao')
    })

    it('409 ALREADY_TRASHED for a field already in the trash', async () => {
      const { cookies, inner } = await seedGroupTable('pedidos')
      const url = `${base}/${itemAt(inner, 0)._id}/archive`

      await supertest(kernel.server).post(url).set('Cookie', cookies)
      const response = await supertest(kernel.server)
        .post(url)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('FIELD_ALREADY_ARCHIVED')
    })

    it('404 FIELD_NOT_FOUND for a field that is not of the group', async () => {
      const { cookies, table } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .post(`${base}/${itemAt(table.fields, 0)._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FIELD_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { inner } = await seedGroupTable('pedidos')
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post(`${base}/${itemAt(inner, 0)._id}/archive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server).post(
        `${base}/${itemAt(inner, 0)._id}/archive`,
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Group Field Send To Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 FIELD_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedGroupTable('pedidos')

    const response = await supertest(kernel.server)
      .post(`${base}/507f1f77bcf86cd799439011/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_FIELD])
    const { inner } = await seedGroupTable(
      'pedidos',
      undefined,
      viewer.permissions,
    )
    const fieldId = itemAt(inner, 0)._id

    const response = await supertest(kernel.server)
      .post(`${base}/${fieldId}/archive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(
      (await stores.fields.collection().findOne({ _id: fieldId }))?.trashed,
    ).toBe(false)
  })
})

/** The subfield trash cases of the API suite (GFLD-01). */
describe('E2E Group Field Send To Trash over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('closes the permissions; non-existent group 404, native 403, locked 403, long id refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Lixeira')
    const locked = await addGroupField(cookies, table.slug, 'itens', {
      name: 'Trava',
      type: 'TEXT_SHORT',
      locked: true,
    })
    const list: Array<{ _id: string; native?: boolean }> = (
      await supertest(kernel.server)
        .get(`/tables/${table.slug}/groups/itens/fields`)
        .set('Cookie', cookies)
    ).body
    const native = String(list.find((field) => field.native)?._id)
    const trash = (group: string, id: string): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/groups/${group}/fields/${id}/archive`)
        .set('Cookie', cookies)

    const trashed = await trash('itens', table.sub.qtd)
    const noGroup = await trash('nao-existe', table.sub.descricao)
    const nativeTrash = await trash('itens', native)
    const lockedTrash = await trash('itens', locked._id)
    const long = await trash('itens', 'a'.repeat(256))

    expect(trashed.statusCode).toBe(200)
    expect(trashed.body.trashed).toBe(true)
    expect(trashed.body.permissions).toEqual({
      list: { kind: 'NOBODY', group: null },
      form: { kind: 'NOBODY', group: null },
      detail: { kind: 'NOBODY', group: null },
    })
    expect(noGroup.statusCode).toBe(404)
    expect(noGroup.body.code).toBe('GROUP_NOT_FOUND')
    expect(nativeTrash.statusCode).toBe(403)
    expect(nativeTrash.body.code).toBe('NATIVE_FIELD_CANNOT_BE_TRASHED')
    expect(lockedTrash.statusCode).toBe(403)
    expect(lockedTrash.body.code).toBe('FIELD_LOCKED')
    expect([400, 422]).toContain(long.statusCode)
  })
})
