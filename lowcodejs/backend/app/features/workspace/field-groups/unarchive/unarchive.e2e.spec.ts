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
import {
  provisionGroupTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import { seedGroupTable } from '#tests/table-seed-fixtures'

const base = '/tables/pedidos/groups/itens/fields'

describe('E2E Group Field Remove From Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/groups/:groupSlug/fields/:fieldId/unarchive', () => {
    it('takes the field out of the trash', async () => {
      const { cookies, table, inner } = await seedGroupTable('pedidos')
      const fieldId = itemAt(inner, 0)._id
      const trashed = await supertest(kernel.server)
        .post(`${base}/${fieldId}/archive`)
        .set('Cookie', cookies)
      expect(trashed.statusCode).toBe(200)

      const response = await supertest(kernel.server)
        .patch(`${base}/${fieldId}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        (await stores.fields.collection().findOne({ _id: fieldId }))?.trashed,
      ).toBe(false)
      const stored = await stores.tables
        .collection()
        .findOne({ _id: table._id })
      expect(stored?.groups[0]._schema).toHaveProperty('descricao')
    })

    it('409 NOT_TRASHED for a field outside the trash', async () => {
      const { cookies, inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .patch(`${base}/${itemAt(inner, 0)._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('FIELD_NOT_ARCHIVED')
    })

    it('404 GROUP_NOT_FOUND for a group the table does not have', async () => {
      const { cookies, inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server)
        .patch(
          `/tables/pedidos/groups/nao-existe/fields/${itemAt(inner, 0)._id}/unarchive`,
        )
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('GROUP_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { inner } = await seedGroupTable('pedidos')
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .patch(`${base}/${itemAt(inner, 0)._id}/unarchive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { inner } = await seedGroupTable('pedidos')

      const response = await supertest(kernel.server).patch(
        `${base}/${itemAt(inner, 0)._id}/unarchive`,
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Group Field Remove From Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 FIELD_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedGroupTable('pedidos')

    const response = await supertest(kernel.server)
      .patch(`${base}/507f1f77bcf86cd799439011/unarchive`)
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
    await stores.fields
      .collection()
      .updateOne(
        { _id: fieldId },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .patch(`${base}/${fieldId}/unarchive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(
      (await stores.fields.collection().findOne({ _id: fieldId }))?.trashed,
    ).toBe(true)
  })
})

/** The subfield restore cases of the API suite (GFLD-01). */
describe('E2E Group Field Remove From Trash over a provisioned table', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('gives back the permissions; non-existent group 404; long id refused', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionGroupTable(cookies, 'Grupo Restaura')
    const base = `/tables/${table.slug}/groups`
    await supertest(kernel.server)
      .post(`${base}/itens/fields/${table.sub.qtd}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const restore = (group: string, id: string): supertest.Test =>
      supertest(kernel.server)
        .patch(`${base}/${group}/fields/${id}/unarchive`)
        .set('Cookie', cookies)

    const restored = await restore('itens', table.sub.qtd)
    const noGroup = await restore('nao-existe', table.sub.qtd)
    const long = await restore('itens', 'a'.repeat(256))

    expect(restored.statusCode).toBe(200)
    expect(restored.body.trashed).toBe(false)
    expect(restored.body.permissions).toEqual(PUBLIC_FIELD_PERMISSIONS)
    expect(noGroup.statusCode).toBe(404)
    expect(noGroup.body.code).toBe('GROUP_NOT_FOUND')
    expect([400, 422]).toContain(long.statusCode)
  })
})
