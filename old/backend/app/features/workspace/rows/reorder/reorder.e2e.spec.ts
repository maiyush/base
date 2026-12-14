import {
  FIELD_FORMAT,
  FIELD_TYPE,
  TABLE_PERMISSION,
  TABLE_STYLE,
  FieldPresets,
} from '@lowcodejs/shared'
import type { FieldCreatePayload } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

// Kanban order field: TEXT_SHORT/INTEGER created and kept by the view
// itself. `locked` is what authorizes the reorder shortcut.
function orderFieldPayload(locked: boolean): FieldCreatePayload {
  return {
    category: [],
    dropdown: [],
    defaultValue: null,
    showInFilter: false,
    permissions: FieldPresets.permissions(false, false, false),
    format: FIELD_FORMAT.INTEGER,
    group: null,
    multiple: false,
    required: false,
    relationship: null,
    name: 'Ordem Kanban',
    slug: 'ordem-kanban',
    type: FIELD_TYPE.TEXT_SHORT,
    locked,
    widthInForm: null,
    widthInList: null,
    widthInDetail: null,
  }
}

async function makeKanbanTable(
  ownerId: string,
  locked = true,
  extra: Array<FieldCreatePayload> = [],
): Promise<string> {
  const { fields } = await seedTable({
    owner: ownerId,
    name: 'Tarefas',
    slug: 'tarefas',
    description: 'Quadro de tarefas',
    style: TABLE_STYLE.KANBAN,
    withTrash: true,
    fields: [orderFieldPayload(locked), ...extra],
  })
  return itemAt(fields, 0)._id.toString()
}

describe('E2E Reorder Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/rows/reorder', () => {
    it('stores the new position of each record in a single request', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)

      const first = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '1' })

      const second = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '2' })

      // Swaps the positions: what was 2 becomes 1.
      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'ordem-kanban',
          items: [
            { _id: second.body._id, order: 1 },
            { _id: first.body._id, order: 2 },
          ],
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(2)

      const movedUp = await supertest(kernel.server)
        .get(`/tables/tarefas/rows/${second.body._id}`)
        .set('Cookie', cookies)
      const movedDown = await supertest(kernel.server)
        .get(`/tables/tarefas/rows/${first.body._id}`)
        .set('Cookie', cookies)

      expect(movedUp.body['ordem-kanban']).toBe('1')
      expect(movedDown.body['ordem-kanban']).toBe('2')
    })

    it('refuses to reorder by a field that is not managed by the view', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id, false)

      const row = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '1' })

      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'ordem-kanban',
          items: [{ _id: row.body._id, order: 2 }],
        })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FIELD_NOT_REORDERABLE')
    })

    /**
     * The shortcut writes without validation, without a script and without a field guard. Only
     * `locked` authorized it, and the natives (`creator`, `status`, `trashedAt`,
     * `_id`) and the forum locked fields are also `locked`: one could
     * swap the creator of a row through the reorder.
     */
    it.each([
      ['nativo', { slug: 'creator', native: true }],
      ['travado que nao e de ordem', { slug: 'mensagem-id', native: false }],
    ])('refuses field %s even being locked', async (_label, spec) => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id, true, [
        {
          ...orderFieldPayload(true),
          name: spec.slug,
          slug: spec.slug,
          format: FIELD_FORMAT.ALPHA_NUMERIC,
          native: spec.native,
        },
      ])
      const row = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '1' })

      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({ field: spec.slug, items: [{ _id: row.body._id, order: 9 }] })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FIELD_NOT_REORDERABLE')
    })

    it('returns 404 when the order field does not exist', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'campo-inexistente',
          items: [{ _id: '507f1f77bcf86cd799439011', order: 1 }],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FIELD_NOT_FOUND')
    })

    it('returns 404 when the table does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/tables/nao-existe/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'ordem-kanban',
          items: [{ _id: '507f1f77bcf86cd799439011', order: 1 }],
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('ignores non-existent records without failing the batch', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)

      const row = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '1' })

      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'ordem-kanban',
          items: [
            { _id: row.body._id, order: 2 },
            { _id: '507f1f77bcf86cd799439011', order: 3 },
          ],
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.modified).toBe(1)
    })

    it('returns 422 when items comes empty', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({ field: 'ordem-kanban', items: [] })

      expect(response.statusCode).toBe(422)
    })

    it('requires authentication', async () => {
      const response = await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .send({
          field: 'ordem-kanban',
          items: [{ _id: '507f1f77bcf86cd799439011', order: 1 }],
        })

      expect(response.statusCode).toBe(401)
    })

    it('refuses more than 500 items and a negative order; whoever does not edit 403', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)
      const card = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '1' })
      const reorder = (
        who: string[],
        items: Array<{ _id: string; order: number }>,
      ): supertest.Test =>
        supertest(kernel.server)
          .patch('/tables/tarefas/rows/reorder')
          .set('Cookie', who)
          .send({ field: 'ordem-kanban', items })
      const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
      await stores.tables
        .collection()
        .updateOne(
          { slug: 'tarefas' },
          { $set: { permissions: viewer.permissions } },
        )

      const many = await reorder(
        cookies,
        Array.from({ length: 501 }, () => ({ _id: card.body._id, order: 1 })),
      )
      const negative = await reorder(cookies, [
        { _id: card.body._id, order: -1 },
      ])
      const denied = await reorder(viewer.cookies, [
        { _id: card.body._id, order: 1 },
      ])

      for (const refused of [many, negative]) {
        expect(refused.statusCode).toBe(422)
        expect(refused.body.code).toBe('VALIDATION_ERROR')
      }
      expect(denied.statusCode).toBe(403)
      expect(denied.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    })

    it('ignores the row in the trash', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await makeKanbanTable(user._id)
      const card = await supertest(kernel.server)
        .post('/tables/tarefas/rows')
        .set('Cookie', cookies)
        .send({ 'ordem-kanban': '3' })
      const path = `/tables/tarefas/rows/${card.body._id}`
      await supertest(kernel.server)
        .patch(`${path}/archive`)
        .set('Cookie', cookies)
        .expect(200)

      await supertest(kernel.server)
        .patch('/tables/tarefas/rows/reorder')
        .set('Cookie', cookies)
        .send({
          field: 'ordem-kanban',
          items: [{ _id: card.body._id, order: 7 }],
        })
      await supertest(kernel.server)
        .patch(`${path}/unarchive`)
        .set('Cookie', cookies)
        .expect(200)
      const shown = await supertest(kernel.server)
        .get(path)
        .set('Cookie', cookies)

      expect(shown.body['ordem-kanban']).toBe('3')
    })
  })
})
