import { FIELD_TYPE, REACTION_TYPE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createTableViewer,
} from '#tests/auth-fixtures'
import {
  cleanDynamicCollections,
  resetTableSuite,
} from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  provisionTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  seedTable,
  seedHiddenGroupSubfield,
  seedScoredRow,
} from '#tests/table-seed-fixtures'

describe('E2E Table Row Reaction Controller', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.reactions.collection().deleteMany({})

    await cleanDynamicCollections()
  })

  describe('POST /tables/:slug/rows/:_id/reaction', () => {
    it('must add the reaction successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'Likes',
            slug: 'likes',
            type: FIELD_TYPE.REACTION,
          }),
        ],
        name: 'Posts',
        slug: 'posts',
        description: 'Posts table',
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/posts/rows')
        .set('Cookie', cookies)
        .send({})

      const rowId = createResponse.body._id

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/${rowId}/reaction`)
        .set('Cookie', cookies)
        .send({
          type: REACTION_TYPE.LIKE,
          // `field` is the slug, not the _id: the use-case matches by
          // `item.slug === payload.field`. The actor comes from the token.
          field: 'likes',
        })

      expect(response.statusCode).toBe(200)
    })

    it('the same reaction again undoes; another type swaps', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'Likes',
            slug: 'likes',
            type: FIELD_TYPE.REACTION,
          }),
        ],
        name: 'Posts',
        slug: 'posts',
        description: 'Posts table',
      })

      const created = await supertest(kernel.server)
        .post('/tables/posts/rows')
        .set('Cookie', cookies)
        .send({})
      const rowId = created.body._id

      const react = (type: string): supertest.Test =>
        supertest(kernel.server)
          .post(`/tables/posts/rows/${rowId}/reaction`)
          .set('Cookie', cookies)
          .send({ type, field: 'likes' })

      // The response carries the field summary (`ReactionSummary`), not the list.
      const liked = await react(REACTION_TYPE.LIKE)
      expect(liked.body.likes).toMatchObject({
        _likeCount: 1,
        _userReaction: REACTION_TYPE.LIKE,
      })

      const undone = await react(REACTION_TYPE.LIKE)
      expect(undone.statusCode).toBe(200)
      expect(undone.body.likes).toMatchObject({
        _likeCount: 0,
        _unlikeCount: 0,
        _userReaction: null,
      })
      expect(await stores.reactions.collection().countDocuments({})).toBe(0)

      await react(REACTION_TYPE.LIKE)
      const switched = await react(REACTION_TYPE.UNLIKE)
      expect(switched.body.likes).toMatchObject({
        _likeCount: 0,
        _unlikeCount: 1,
        _userReaction: REACTION_TYPE.UNLIKE,
      })
      expect(await stores.reactions.collection().countDocuments({})).toBe(1)
    })

    it('the response removes from the group items the subfield the actor does not see', async () => {
      // The response only projected the first level: the FIELD_GROUP item came back
      // with the hidden subfield that the same actor's `show` hides.
      const { master, actor } = await seedHiddenGroupSubfield(
        fieldPayload({
          name: 'Likes',
          slug: 'likes',
          type: FIELD_TYPE.REACTION,
        }),
      )

      const created = await supertest(kernel.server)
        .post('/tables/posts/rows')
        .set('Cookie', master.cookies)
        .send({ itens: [{ descricao: 'visivel', segredo: 'oculto' }] })
      expect(created.statusCode).toBe(201)
      const rowId = created.body._id

      const response = await supertest(kernel.server)
        .post(`/tables/posts/rows/${rowId}/reaction`)
        .set('Cookie', actor.cookies)
        .send({ type: REACTION_TYPE.LIKE, field: 'likes' })
      expect(response.statusCode).toBe(200)
      expect(response.body.itens[0].descricao).toBe('visivel')
      expect(response.body.itens[0]).not.toHaveProperty('segredo')

      const shown = await supertest(kernel.server)
        .get(`/tables/posts/rows/${rowId}`)
        .set('Cookie', actor.cookies)
      expect(shown.statusCode).toBe(200)
      expect(shown.body.itens[0]).not.toHaveProperty('segredo')
    })
  })
})

describe('E2E Table Row Reaction refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.reactions.collection().deleteMany({})
  })

  it('quando o mesmo usuario envia seis votos simultaneos na mesma linha, fica no maximo um voto dele', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.REACTION)
    const send = (): Promise<supertest.Response> =>
      supertest(kernel.server)
        .post(`/tables/posts/rows/${rowId}/reaction`)
        .set('Cookie', cookies)
        .send({ type: REACTION_TYPE.LIKE, field: 'nota' })

    const responses = await Promise.all(Array.from({ length: 6 }, send))

    // A request that reads the row after another finished is a later vote, and
    // answers 200; one that read the same list as a winner answers 409.
    const statuses = new Set(responses.map((r) => r.statusCode))
    expect([...statuses].every((code) => code === 200 || code === 409)).toBe(
      true,
    )
    expect(statuses.has(200)).toBe(true)
    // The invariant: one vote per user per row, and no orphan document.
    expect(
      await stores.reactions.collection().countDocuments({}),
    ).toBeLessThanOrEqual(1)
  })

  it('answers 404 ROW_NOT_FOUND for a row that does not exist and writes nothing', async () => {
    const { cookies } = await seedScoredRow(FIELD_TYPE.REACTION)

    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/507f1f77bcf86cd799439011/reaction')
      .set('Cookie', cookies)
      .send({ type: REACTION_TYPE.LIKE, field: 'nota' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
    expect(await stores.reactions.collection().countDocuments({})).toBe(0)
  })

  it('answers 400 REACTION_FIELD_NOT_FOUND for a field the table does not have', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.REACTION)

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/reaction`)
      .set('Cookie', cookies)
      .send({
        ...{ type: REACTION_TYPE.LIKE, field: 'nota' },
        field: 'outro',
      })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('REACTION_FIELD_NOT_FOUND')
    expect(await stores.reactions.collection().countDocuments({})).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.REACTION)

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/reaction`)
      .set('Cookie', cookies)
      .send({ type: 'NADA', field: 'nota' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('type')
    expect(await stores.reactions.collection().countDocuments({})).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR for a malformed row id', async () => {
    const { cookies } = await seedScoredRow(FIELD_TYPE.REACTION)

    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/nao-e-um-id/reaction')
      .set('Cookie', cookies)
      .send({ type: REACTION_TYPE.LIKE, field: 'nota' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { rowId } = await seedScoredRow(
      FIELD_TYPE.REACTION,
      viewer.permissions,
    )

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/reaction`)
      .set('Cookie', viewer.cookies)
      .send({ type: REACTION_TYPE.LIKE, field: 'nota' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await stores.reactions.collection().countDocuments({})).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/507f1f77bcf86cd799439011/reaction')
      .send({ type: REACTION_TYPE.LIKE, field: 'nota' })

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The reaction of the API suite (ROW-08) with two users: the count adds the
 * two and `_userReaction` is that of whoever reads. A row in the trash does not receive a reaction.
 */
describe('E2E Row Reaction by two users', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('the count adds both and each one reads their own reaction; trash 404', async () => {
    const first = await createAuthenticatedUser()
    const second = await createAuthenticatedUser({
      email: 'segundo-reage@example.com',
    })
    const table = await provisionTable(first.cookies, 'Reacoes')
    await addField(first.cookies, table.slug, {
      name: 'Curtidas',
      type: 'REACTION',
    })
    const row = await addRow(first.cookies, table.slug, { nome: 'reagir' })
    const trashed = await addRow(first.cookies, table.slug, { nome: 'lixo' })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${trashed}/archive`)
      .set('Cookie', first.cookies)
      .expect(200)
    const react = (who: string[], id: string, type: string): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/${id}/reaction`)
        .set('Cookie', who)
        .send({ type, field: 'curtidas' })

    await react(first.cookies, row, REACTION_TYPE.UNLIKE).expect(200)
    const other = await react(second.cookies, row, REACTION_TYPE.LIKE)
    const mine = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${row}`)
      .set('Cookie', first.cookies)
    const onTrash = await react(first.cookies, trashed, REACTION_TYPE.LIKE)

    expect(other.body.curtidas).toEqual({
      _likeCount: 1,
      _unlikeCount: 1,
      _userReaction: REACTION_TYPE.LIKE,
    })
    expect(mine.body.curtidas._userReaction).toBe(REACTION_TYPE.UNLIKE)
    expect(onTrash.statusCode).toBe(404)
    expect(onTrash.body.code).toBe('ROW_NOT_FOUND')
  })
})

/**
 * The reaction and the rating under field visibility (FLD-09): the response does not
 * return the field without detail, and the hidden group does not exist for whoever does not see it.
 */
describe('E2E Row Reaction field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('reaction and rating do not return the field without detail; hidden group 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)
    const path = `/tables/${vis.slug}/rows/${vis.rowId}`

    const reacted = await supertest(kernel.server)
      .post(`${path}/reaction`)
      .set('Cookie', vis.custom.cookies)
      .send({ type: 'LIKE', field: 'curtidas' })
    const rated = await supertest(kernel.server)
      .post(`${path}/evaluation`)
      .set('Cookie', vis.custom.cookies)
      .send({ value: 4, field: 'nota' })
    const hidden = await supertest(kernel.server)
      .get(`${path}/groups/oculto`)
      .set('Cookie', vis.custom.cookies)

    expect(reacted.statusCode).toBe(200)
    expect(reacted.body.sigilo).toBeUndefined()
    expect(rated.statusCode).toBe(200)
    expect(rated.body.sigilo).toBeUndefined()
    expect(hidden.statusCode).toBe(404)
    expect(hidden.body.code).toBe('GROUP_NOT_FOUND')
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Reaction on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/reaction`)
      .set('Cookie', outsider)
      .send({ type: REACTION_TYPE.LIKE, field: 'likes' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
