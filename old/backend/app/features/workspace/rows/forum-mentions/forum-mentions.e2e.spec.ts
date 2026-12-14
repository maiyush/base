import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedForumTable,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * Unread forum mentions counter
 * (`GET /tables/:slug/forum/mentions/unread`). The channel badge counted
 * from the listing, which hides the `mensagens` group in the `list` context of
 * whoever is not privileged: the registered one never saw the counter (FE-135). The
 * fixture is the messages spec one, with the group hidden on the listing.
 */
describe('E2E Forum Mentions Unread Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  async function registeredViewer(): Promise<{
    cookies: string[]
    userId: string
    groupId: string
  }> {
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
    return {
      cookies: viewer.cookies,
      userId: viewer.user._id,
      groupId: String(group?._id),
    }
  }

  it('counts the unread mentions of the registered one per channel, with the group hidden on the listing', async () => {
    const viewer = await registeredViewer()
    const { cookies, table, rowId } = await seedForumTable({
      viewerGroupId: viewer.groupId,
      messagesHiddenInList: true,
    })
    const base = `/tables/canais/rows/${rowId}/forum/messages`

    for (const text of ['Oi @registered', 'De novo @registered']) {
      const posted = await supertest(kernel.server)
        .post(base)
        .set('Cookie', cookies)
        .send({ text, mentions: [viewer.userId] })
      expect(posted.statusCode).toBe(200)
    }
    // A message without a mention does not count.
    await supertest(kernel.server)
      .post(base)
      .set('Cookie', cookies)
      .send({ text: 'Sem mencao' })

    // The listing does not deliver the messages to the registered one: it was from it that the badge counted.
    const list = await supertest(kernel.server)
      .get('/tables/canais/rows/paginated')
      .set('Cookie', viewer.cookies)
    expect(list.statusCode).toBe(200)
    expect(list.body.data[0]?.mensagens).toBeUndefined()

    const unread = await supertest(kernel.server)
      .get('/tables/canais/forum/mentions/unread')
      .set('Cookie', viewer.cookies)
    expect(unread.statusCode).toBe(200)
    expect(unread.body).toEqual({ channels: { [rowId]: 2 } })

    // Marking one as read lowers the counter.
    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    const firstId = String(stored?.mensagens[0]['mensagem-id'])
    const read = await supertest(kernel.server)
      .put(`${base}/${firstId}/mention-read`)
      .set('Cookie', viewer.cookies)
    expect(read.statusCode).toBe(200)

    const after = await supertest(kernel.server)
      .get('/tables/canais/forum/mentions/unread')
      .set('Cookie', viewer.cookies)
    expect(after.body).toEqual({ channels: { [rowId]: 1 } })

    // The author was not mentioned: nothing to count, and nothing of the content comes out.
    const author = await supertest(kernel.server)
      .get('/tables/canais/forum/mentions/unread')
      .set('Cookie', cookies)
    expect(author.statusCode).toBe(200)
    expect(author.body).toEqual({ channels: {} })
  })

  it('a self-mention does not count as unread (#24)', async () => {
    const { cookies, userId, rowId } = await seedForumTable({
      messagesHiddenInList: true,
    })

    const posted = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/forum/messages`)
      .set('Cookie', cookies)
      .send({ text: 'Nota para mim', mentions: [userId] })
    expect(posted.statusCode).toBe(200)

    const unread = await supertest(kernel.server)
      .get('/tables/canais/forum/mentions/unread')
      .set('Cookie', cookies)
    expect(unread.statusCode).toBe(200)
    expect(unread.body).toEqual({ channels: {} })
  })

  it('a table that is not a forum answers empty and without a session 401', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedTable({
      owner: user._id,
      slug: 'lista',
      fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
    })
    const response = await supertest(kernel.server)
      .get('/tables/lista/forum/mentions/unread')
      .set('Cookie', cookies)
    expect(response.statusCode).toBe(200)
    expect(response.body).toEqual({ channels: {} })

    const anonymous = await supertest(kernel.server).get(
      '/tables/lista/forum/mentions/unread',
    )
    expect(anonymous.statusCode).toBe(401)
  })
})
