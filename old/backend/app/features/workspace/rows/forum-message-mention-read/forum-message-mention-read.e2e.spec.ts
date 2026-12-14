import { TABLE_STYLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedForumTable,
  seedTableWithGroup,
  seedUnreadableRow,
} from '#tests/table-seed-fixtures'

/**
 * `PUT /tables/:slug/rows/:_id/forum/messages/:messageId/mention-read`: marks
 * the user mention as seen on the forum message.
 */
describe('E2E Forum Message Mention Read Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('mention-read marks the mention as seen only for whoever was mentioned', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const other = await createAuthenticatedUser({
      email: 'mencionado@lowcodejs.test',
    })
    const base = `/tables/canais/rows/${rowId}/forum/messages`

    const posted = await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ text: 'Ola @mencionado', mentions: [other.user._id] })
    expect(posted.statusCode).toBe(200)
    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    const messageId = String(stored?.mensagens[0]['mensagem-id'])

    // Whoever was not mentioned marks nothing.
    const notMentioned = await supertest(kernel.server)
      .put(`${base}/${messageId}/mention-read`)
      .set('Cookie', cookies)
    expect(notMentioned.statusCode).toBe(404)
    expect(notMentioned.body.code).toBe('FORUM_MENTION_NOT_FOUND')

    const read = await supertest(kernel.server)
      .put(`${base}/${messageId}/mention-read`)
      .set('Cookie', other.cookies)
    expect(read.statusCode).toBe(200)
    const after = await rows.findOne({ _id: rowId })
    expect(after?.mensagens[0]['mencoes-visualizadas'].map(String)).toContain(
      other.user._id,
    )
  })

  it('marking again stays 200 and a missing message answers 404', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const other = await createAuthenticatedUser({
      email: 'mencionado-duas@lowcodejs.test',
    })
    const base = `/tables/canais/rows/${rowId}/forum/messages`
    await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ text: 'Ola', mentions: [other.user._id] })
      .expect(200)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    const path = `${base}/${String(stored?.mensagens[0]['mensagem-id'])}/mention-read`
    const read = (target: string): supertest.Test =>
      supertest(kernel.server).put(target).set('Cookie', other.cookies)

    const first = await read(path)
    const second = await read(path)
    const missing = await read(`${base}/nao-existe/mention-read`)

    expect(first.statusCode).toBe(200)
    expect(second.statusCode).toBe(200)
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('FORUM_MESSAGE_NOT_FOUND')
  })

  it('a messages group without mencoes-visualizadas answers 400', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTableWithGroup({
      owner: user._id,
      slug: 'sem-lidas',
      style: TABLE_STYLE.FORUM,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      group: {
        slug: 'mensagens',
        name: 'Mensagens',
        fields: [fieldPayload({ name: 'Texto', slug: 'texto' })],
      },
    })
    const channel = await supertest(kernel.server)
      .post('/tables/sem-lidas/rows')
      .set('Cookie', cookies)
      .send({ nome: 'canal' })

    const response = await supertest(kernel.server)
      .put(
        `/tables/sem-lidas/rows/${channel.body._id}/forum/messages/x/mention-read`,
      )
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('FORUM_MENTION_READ_FIELD_NOT_FOUND')
  })
})

/**
 * `_standards/backend.md` §4.6: a private channel the actor is outside of answers
 * exactly as a missing channel, and not 403 FORUM_CHANNEL_ACCESS_DENIED.
 */
describe('E2E Forum Message Mention Read on a channel the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a reader outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([])

    const response = await supertest(kernel.server)
      .put(`/tables/canais/rows/${rowId}/forum/messages/x/mention-read`)
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
