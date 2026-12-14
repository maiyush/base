import {
  STORAGE_LOCATION,
  TABLE_PERMISSION,
  TABLE_STYLE,
} from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { logger } from '#core/logger'
import NotificationService from '#services/notification/notification.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedForumTable,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * Post a forum message (`POST /tables/:slug/rows/:_id/forum/messages`) to the
 * `mensagens` group of a FORUM table. The path writes the whole array of the
 * group through `findOneAndUpdate` (the same `$set` in both drivers).
 */
describe('E2E Forum Message Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('posts the message to the channel messages group', async () => {
    const { cookies, table, rowId } = await seedForumTable()

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Ola, forum' })

    expect(posted.statusCode).toBe(200)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens).toHaveLength(1)
    expect(stored?.mensagens[0].texto).toBe('Ola, forum')
    expect(String(stored?.mensagens[0]['mensagem-id']).length).toBeGreaterThan(
      0,
    )
  })

  it('401 without a session', async () => {
    const { rowId } = await seedForumTable()

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .send({ text: 'x' })

    expect(response.statusCode).toBe(401)
  })

  it('a table that is not a forum answers 400', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      slug: 'lista',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const row = await supertest(kernel.server)
      .post('/tables/lista/rows')
      .set('Cookie', cookies)
      .send({ nome: 'x' })
    const response = await supertest(kernel.server)
      .post(`/tables/lista/rows/${row.body._id}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'x' })
    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('FORUM_TABLE_REQUIRED')
  })

  /**
   * Mentioning whoever does not see the private channel sent the message text
   * by e-mail and notification outside of it. Fails with the old code.
   */
  it('a mention of someone who is not a member of the private channel is discarded', async () => {
    const { cookies, table, rowId } = await seedForumTable({ members: true })
    const outsider = await createAuthenticatedUser({
      email: 'fora-do-canal@lowcodejs.test',
    })

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Segredo do canal', mentions: [outsider.user._id] })
    expect(posted.statusCode).toBe(200)

    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    expect(stored?.mensagens[0].mencoes.map(String)).not.toContain(
      outsider.user._id,
    )
    const notified = await stores.notification
      .collection()
      .countDocuments({ userId: outsider.user._id })
    expect(notified).toBe(0)
  })

  /**
   * The `mensagens` group is read by the whole channel: the e-mail of the mentioned ones
   * stored there leaked the address of whoever was cited. Fails with the old
   * code.
   */
  it('the message does not keep the e-mail of whoever was mentioned', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const other = await createAuthenticatedUser({
      email: 'citado@lowcodejs.test',
    })

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Oi', mentions: [other.user._id] })
    expect(posted.statusCode).toBe(200)

    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    expect(JSON.stringify(stored?.mensagens)).not.toContain(
      'citado@lowcodejs.test',
    )
    expect(stored?.mensagens[0]['mencoes-notificadas']).toContain(
      other.user._id,
    )
  })

  /**
   * An attachment was any string: a Storage id of another environment (or one that
   * does not even exist) went into the message and the signed URL hook served it to whoever
   * reads the channel. Fails with the old code.
   */
  it('an attachment that is not a Storage of the environment is refused', async () => {
    const { cookies, table, rowId } = await seedForumTable()

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Com anexo', attachments: ['64b000000000000000000000'] })
    expect(posted.statusCode).toBe(400)
    expect(posted.body.code).toBe('FORUM_ATTACHMENT_INVALID')

    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    expect(stored?.mensagens ?? []).toHaveLength(0)
  })

  // Any Storage id of the workspace went in, and every read of
  // the channel signed a download URL for someone else's private file.
  it('refuses an attachment uploaded by someone else and keeps the own one', async () => {
    const { cookies, userId, rowId } = await seedForumTable()
    const victim = await createAuthenticatedUser({
      email: 'vitima@lowcodejs.test',
    })
    const file = (owner: string, name: string): Promise<{ _id: unknown }> =>
      stores.storages.create({
        filename: name,
        mimetype: 'application/pdf',
        originalName: name,
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        owner,
      })
    const alien = await file(victim.user._id, 'alheio.pdf')
    const own = await file(userId, 'meu.pdf')

    const refused = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Olha', attachments: [String(alien._id)] })
    expect(refused.statusCode).toBe(400)
    expect(refused.body.code).toBe('FORUM_ATTACHMENT_INVALID')

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Meu', attachments: [String(own._id)] })
    expect(posted.statusCode).toBe(200)
  })

  /**
   * The row returned by the message POST carried the field the `detail`
   * binding hides from the actor — the same `show` projection was not applied.
   * Fails with the old code.
   */
  it('the returned row hides the hidden field from whoever does not see it', async () => {
    const registeredGroup = await stores.userGroups
      .collection()
      .findOne({ slug: 'registered' })
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'registered',
      groupName: 'Registered',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_FIELD,
        TABLE_PERMISSION.VIEW_ROW,
      ],
    })
    const group = await stores.userGroups
      .collection()
      .findOne({ slug: 'registered' })
    const { rowId } = await seedForumTable({
      hiddenSecret: true,
      viewerGroupId: String(group?._id ?? registeredGroup?._id),
    })

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', viewer.cookies)
      .send({ text: 'Oi' })
    expect(posted.statusCode).toBe(200)
    expect(posted.body.nome).toBe('Geral')
    expect(posted.body.segredo).toBeUndefined()
  })

  /**
   * The notification insert ran inside the request after the message was
   * saved, so its failure answered 500 for a message that was already
   * posted. It now leaves by domain event and the failure is logged.
   */
  it('a failed notification insert keeps the post 2xx and is logged', async () => {
    const { cookies, table, rowId } = await seedForumTable()
    const other = await createAuthenticatedUser({
      email: 'mencionado-falha@lowcodejs.test',
    })
    const notify = vi
      .spyOn(
        getInstanceByToken<NotificationService>(NotificationService),
        'notify',
      )
      .mockRejectedValue(new Error('notification insert failed'))
    const logged = vi.spyOn(logger, 'error')

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Oi', mentions: [other.user._id] })

    expect(posted.statusCode).toBe(200)
    expect(notify).toHaveBeenCalled()
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens).toHaveLength(1)
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'forum.message.posted' }),
      '[domain-events][subscriber-error]',
    )
  })
})

describe('E2E Forum Message Create refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 400 FORUM_MESSAGE_EMPTY and writes nothing', async () => {
    const { cookies, table, rowId } = await seedForumTable()

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: '' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('FORUM_MESSAGE_EMPTY')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens ?? []).toHaveLength(0)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, table, rowId } = await seedForumTable()

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Ola', attachments: 'nao-e-lista' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('attachments')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens ?? []).toHaveLength(0)
  })

  it('answers 404 ROW_NOT_FOUND for a channel that does not exist', async () => {
    const { cookies } = await seedForumTable()

    const response = await supertest(kernel.server)
      .post('/tables/canais/rows/507f1f77bcf86cd799439011/forum/messages')
      .set('Cookie', cookies)
      .send({ text: 'Ola' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR for a malformed channel id', async () => {
    const { cookies } = await seedForumTable()

    const response = await supertest(kernel.server)
      .post('/tables/canais/rows/nao-e-um-id/forum/messages')
      .set('Cookie', cookies)
      .send({ text: 'Ola' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 404 ROW_NOT_FOUND outside a private channel, as a missing channel, and writes nothing', async () => {
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'leitor-forum',
      groupName: 'Leitor do forum',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE, TABLE_PERMISSION.VIEW_ROW],
    })
    const { table, rowId } = await seedForumTable({
      members: true,
      viewerGroupId: reader.groupId,
    })

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', reader.cookies)
      .send({ text: 'Ola' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.mensagens ?? []).toHaveLength(0)
  })
})

/**
 * The forum messages of the API suite (FORUM-01 and FORUM-02): a mention and
 * a reply notify with the message anchor, empty and large bodies
 * are refused, the four message routes refuse the same way a table
 * that is not a forum and a forum without a messages group, and the private channel does not
 * show itself to whoever is not a member.
 */
describe('E2E Forum Message rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  /** The four message routes of a channel, for the refusal matrices. */
  function messageRoutes(
    slug: string,
    rowId: string,
  ): Array<[string, () => supertest.Test]> {
    const base = `/tables/${slug}/rows/${rowId}/forum/messages`
    const agent = (): supertest.Agent => supertest(kernel.server)
    return [
      ['POST', (): supertest.Test => agent().post(base).send({ text: 'x' })],
      [
        'PUT',
        (): supertest.Test => agent().put(`${base}/x`).send({ text: 'x' }),
      ],
      ['DELETE', (): supertest.Test => agent().delete(`${base}/x`)],
      [
        'mention-read',
        (): supertest.Test => agent().put(`${base}/x/mention-read`),
      ],
    ]
  }

  it('the mention notifies the mentioned one with the anchor and the reply notifies the author', async () => {
    const { cookies, userId, table, rowId } = await seedForumTable()
    const other = await createAuthenticatedUser({
      email: 'citado@lowcodejs.test',
    })
    const base = `/tables/canais/rows/${rowId}/forum/messages`
    const notifications = (user: string): Promise<number> =>
      stores.notification
        .collection()
        .countDocuments({ userId: user, type: 'FORUM_MENTION' })

    await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ text: 'ola @citado', mentions: [other.user._id] })
      .expect(200)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    const messageId = String(stored?.mensagens[0]['mensagem-id'])
    await vi.waitFor(async () =>
      expect(await notifications(other.user._id)).toBe(1),
    )
    const anchored = await stores.notification
      .collection()
      .findOne({ userId: other.user._id })
    await supertest(kernel.server)
      .post(base)
      .set('Cookie', other.cookies)
      .send({ text: 'resposta', replyTo: messageId })
      .expect(200)

    expect(messageId).toMatch(/^[0-9a-f-]{36}$/)
    expect(anchored?.source.anchorId).toBe(messageId)
    await vi.waitFor(async () =>
      expect(await notifications(userId)).toBeGreaterThanOrEqual(1),
    )
  })

  it('only markup 400, above 1 MiB 413, a malformed mention does not bring it down', async () => {
    const { cookies, rowId } = await seedForumTable()
    const post = (body: object): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/canais/rows/${rowId}/forum/messages`)
        .set('Cookie', cookies)
        .send(body)

    const markup = await post({ text: '**' })
    const huge = await post({ text: 'x'.repeat(1024 * 1024 + 1) })
    const badMention = await post({ text: 'oi', mentions: ['abc'] })

    expect(markup.statusCode).toBe(400)
    expect(markup.body.code).toBe('FORUM_MESSAGE_EMPTY')
    expect(huge.statusCode).toBe(413)
    expect([200, 400, 422]).toContain(badMention.statusCode)
  })

  it('a table that is not a forum and a forum without a messages group refuse the four routes', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      slug: 'sem-grupo',
      style: TABLE_STYLE.FORUM,
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const plain = await provisionTable(cookies, 'Nao Forum')
    const channel = await supertest(kernel.server)
      .post('/tables/sem-grupo/rows')
      .set('Cookie', cookies)
      .send({ nome: 'canal' })
    const row = await addRow(cookies, plain.slug, { nome: 'linha' })

    for (const [label, request] of messageRoutes(
      'sem-grupo',
      String(channel.body._id),
    )) {
      const response = await request().set('Cookie', cookies)
      expect(response.statusCode, label).toBe(400)
      expect(response.body.code, label).toBe('FORUM_MESSAGES_FIELD_NOT_FOUND')
    }
    for (const [label, request] of messageRoutes(plain.slug, row)) {
      const response = await request().set('Cookie', cookies)
      expect(response.statusCode, label).toBe(400)
      expect(response.body.code, label).toBe('FORUM_TABLE_REQUIRED')
    }
  })

  it('private channel: whoever is not a member does not read, list nor touch the messages', async () => {
    const reader = await createAuthenticatedUserInGroup({
      groupSlug: 'leitor-privado',
      groupName: 'Leitor privado',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE, TABLE_PERMISSION.VIEW_ROW],
    })
    const { cookies, table, rowId } = await seedForumTable({
      members: true,
      viewerGroupId: reader.groupId,
    })
    await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'so membros' })
      .expect(200)
    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    const messageId = String(stored?.mensagens[0]['mensagem-id'])
    const base = `/tables/canais/rows/${rowId}/forum/messages/${messageId}`

    const shown = await supertest(kernel.server)
      .get(`/tables/canais/rows/${rowId}`)
      .set('Cookie', reader.cookies)
    const listed = await supertest(kernel.server)
      .get('/tables/canais/rows/paginated')
      .set('Cookie', reader.cookies)
    const refusals = [
      await supertest(kernel.server)
        .put(base)
        .set('Cookie', reader.cookies)
        .send({ text: 'x' }),
      await supertest(kernel.server).delete(base).set('Cookie', reader.cookies),
      await supertest(kernel.server)
        .put(`${base}/mention-read`)
        .set('Cookie', reader.cookies),
    ]

    expect(shown.statusCode).toBe(404)
    expect(shown.body.code).toBe('ROW_NOT_FOUND')
    expect(
      listed.body.data.map((row: { _id: string }) => row._id),
    ).not.toContain(rowId)
    // The same answer as `show`: the private channel does not exist for the reader.
    for (const response of refusals) {
      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ROW_NOT_FOUND')
    }
  })
})
