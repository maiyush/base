import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  postForumMessage,
  rowCollection,
  seedForumTable,
  seedUnreadableRow,
} from '#tests/table-seed-fixtures'

describe('E2E Forum Message Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('DELETE /tables/:slug/rows/:_id/forum/messages/:messageId', () => {
    it('the author deletes their own message', async () => {
      const { cookies, table, rowId } = await seedForumTable()
      const messageId = await postForumMessage(cookies, table, rowId, 'Ola')

      const response = await supertest(kernel.server)
        .delete(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      const stored = await (
        await rowCollection(table)
      ).findOne({
        _id: rowId,
      })
      expect(stored?.mensagens).toHaveLength(0)
    })

    it('403 FORUM_MESSAGE_AUTHOR_REQUIRED for whoever is not the author', async () => {
      const { cookies, table, rowId } = await seedForumTable()
      const messageId = await postForumMessage(cookies, table, rowId, 'Ola')
      const other = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .delete(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
        .set('Cookie', other.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORUM_MESSAGE_AUTHOR_REQUIRED')
    })

    it('404 FORUM_MESSAGE_NOT_FOUND for a message the channel does not have', async () => {
      const { cookies, rowId } = await seedForumTable()

      const response = await supertest(kernel.server)
        .delete(`/tables/canais/rows/${rowId}/forum/messages/nao-existe`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FORUM_MESSAGE_NOT_FOUND')
    })

    it('404 ROW_NOT_FOUND for a non-existent channel', async () => {
      const { cookies } = await seedForumTable()

      const response = await supertest(kernel.server)
        .delete('/tables/canais/rows/507f1f77bcf86cd799439011/forum/messages/x')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { rowId } = await seedForumTable()

      const response = await supertest(kernel.server).delete(
        `/tables/canais/rows/${rowId}/forum/messages/qualquer`,
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Forum Message Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('keeps the message when the author check refuses', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const messageId = await postForumMessage(cookies, table, rowId, 'Ola')
    const other = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
      .set('Cookie', other.cookies)

    expect(response.statusCode).toBe(403)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens).toHaveLength(1)
  })

  it('answers 422 VALIDATION_ERROR for a malformed channel id', async () => {
    const { cookies } = await seedForumTable()

    const response = await supertest(kernel.server)
      .delete('/tables/canais/rows/nao-e-um-id/forum/messages/x')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})

/**
 * `_standards/backend.md` §4.6: a private channel the actor is outside of answers
 * exactly as a missing channel, and not 403 FORUM_CHANNEL_ACCESS_DENIED.
 */
describe('E2E Forum Message Delete on a channel the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a reader outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([])

    const response = await supertest(kernel.server)
      .delete(`/tables/canais/rows/${rowId}/forum/messages/x`)
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
