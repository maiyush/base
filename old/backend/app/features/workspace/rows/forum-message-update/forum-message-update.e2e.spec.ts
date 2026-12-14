import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  postForumMessage,
  rowCollection,
  seedForumTable,
  seedUnreadableRow,
} from '#tests/table-seed-fixtures'

describe('E2E Forum Message Update Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PUT /tables/:slug/rows/:_id/forum/messages/:messageId', () => {
    it('the author edits the text of their own message', async () => {
      const { cookies, table, rowId } = await seedForumTable()
      const messageId = await postForumMessage(cookies, table, rowId, 'Ola')

      const response = await supertest(kernel.server)
        .put(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
        .set('Cookie', cookies)
        .send({ text: 'Ola (editado)' })

      expect(response.statusCode).toBe(200)
      const stored = await (
        await rowCollection(table)
      ).findOne({
        _id: rowId,
      })
      expect(stored?.mensagens[0].texto).toBe('Ola (editado)')
    })

    it('400 FORUM_MESSAGE_EMPTY for a message with only markup and without attachment', async () => {
      const { cookies, table, rowId } = await seedForumTable()
      const messageId = await postForumMessage(cookies, table, rowId, 'Ola')

      const response = await supertest(kernel.server)
        .put(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
        .set('Cookie', cookies)
        .send({ text: '**' })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('FORUM_MESSAGE_EMPTY')
    })

    it('403 FORUM_MESSAGE_AUTHOR_REQUIRED for whoever is not the author', async () => {
      const { cookies, table, rowId } = await seedForumTable()
      const messageId = await postForumMessage(cookies, table, rowId, 'Ola')
      const other = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
        .set('Cookie', other.cookies)
        .send({ text: 'Invasor' })

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORUM_MESSAGE_AUTHOR_REQUIRED')
    })

    it('404 FORUM_MESSAGE_NOT_FOUND for a message the channel does not have', async () => {
      const { cookies, rowId } = await seedForumTable()

      const response = await supertest(kernel.server)
        .put(`/tables/canais/rows/${rowId}/forum/messages/nao-existe`)
        .set('Cookie', cookies)
        .send({ text: 'x' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FORUM_MESSAGE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const { rowId } = await seedForumTable()

      const response = await supertest(kernel.server)
        .put(`/tables/canais/rows/${rowId}/forum/messages/qualquer`)
        .send({ text: 'x' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Forum Message Update refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('keeps the text when the author check refuses', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const messageId = await postForumMessage(cookies, table, rowId, 'Ola')
    const other = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put(`/tables/canais/rows/${rowId}/forum/messages/${messageId}`)
      .set('Cookie', other.cookies)
      .send({ text: 'Invasor' })

    expect(response.statusCode).toBe(403)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens[0].texto).toBe('Ola')
  })

  it('answers 404 ROW_NOT_FOUND for a channel that does not exist', async () => {
    const { cookies } = await seedForumTable()

    const response = await supertest(kernel.server)
      .put('/tables/canais/rows/507f1f77bcf86cd799439011/forum/messages/x')
      .set('Cookie', cookies)
      .send({ text: 'x' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR for a malformed channel id', async () => {
    const { cookies } = await seedForumTable()

    const response = await supertest(kernel.server)
      .put('/tables/canais/rows/nao-e-um-id/forum/messages/x')
      .set('Cookie', cookies)
      .send({ text: 'x' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('the edit notifies only the new mention and refuses an attachment that does not exist', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const first = await createAuthenticatedUser({
      email: 'primeiro-citado@lowcodejs.test',
    })
    const second = await createAuthenticatedUser({
      email: 'segundo-citado@lowcodejs.test',
    })
    const base = `/tables/canais/rows/${rowId}/forum/messages`
    await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ text: 'ola', mentions: [first.user._id] })
      .expect(200)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    const path = `${base}/${String(stored?.mensagens[0]['mensagem-id'])}`
    const mentions = (user: string): Promise<number> =>
      stores.notification
        .collection()
        .countDocuments({ userId: user, type: 'FORUM_MENTION' })
    await vi.waitFor(async () => expect(await mentions(first.user._id)).toBe(1))

    const edited = await supertest(kernel.server)
      .put(path)
      .set('Cookie', cookies)
      .send({ text: 'editado', mentions: [first.user._id, second.user._id] })
    const attachment = await supertest(kernel.server)
      .put(path)
      .set('Cookie', cookies)
      .send({ attachments: ['507f1f77bcf86cd799439011'] })

    expect(edited.statusCode).toBe(200)
    await vi.waitFor(async () =>
      expect(await mentions(second.user._id)).toBe(1),
    )
    expect(await mentions(first.user._id)).toBe(1)
    expect(attachment.statusCode).toBe(400)
    expect(attachment.body.code).toBe('FORUM_ATTACHMENT_INVALID')
  })
})

/**
 * `_standards/backend.md` §4.6: a private channel the actor is outside of answers
 * exactly as a missing channel, and not 403 FORUM_CHANNEL_ACCESS_DENIED.
 */
describe('E2E Forum Message Update on a channel the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a reader outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([])

    const response = await supertest(kernel.server)
      .put(`/tables/canais/rows/${rowId}/forum/messages/x`)
      .set('Cookie', outsider)
      .send({ text: 'x' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
