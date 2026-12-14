import { FIELD_TYPE, TABLE_PERMISSION } from '@lowcodejs/shared'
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
import { addField, addRow, provisionTable } from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  seedTable,
  seedHiddenGroupSubfield,
  seedScoredRow,
} from '#tests/table-seed-fixtures'

describe('E2E Table Row Evaluation Controller', () => {
  beforeEach(async () => {
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.evaluations.collection().deleteMany({})

    await cleanDynamicCollections()
  })

  describe('POST /tables/:slug/rows/:_id/evaluation', () => {
    it('must add the rating successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'Rating',
            slug: 'rating',
            type: FIELD_TYPE.EVALUATION,
          }),
        ],
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({})

      const rowId = createResponse.body._id

      const response = await supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/${rowId}/evaluation`)
        .set('Cookie', cookies)
        .send({
          value: 5,
          // `field` is the slug, not the _id: the use-case matches by
          // `item.slug === payload.field`.
          field: 'rating',
        })

      expect(response.statusCode).toBe(200)
    })

    it('the response removes from the group items the subfield the actor does not see', async () => {
      // The response only projected the first level: the FIELD_GROUP item came back
      // with the hidden subfield that the same actor's `show` hides.
      const { master, actor } = await seedHiddenGroupSubfield(
        fieldPayload({
          name: 'Rating',
          slug: 'rating',
          type: FIELD_TYPE.EVALUATION,
        }),
      )

      const created = await supertest(kernel.server)
        .post('/tables/posts/rows')
        .set('Cookie', master.cookies)
        .send({ itens: [{ descricao: 'visivel', segredo: 'oculto' }] })
      expect(created.statusCode).toBe(201)
      const rowId = created.body._id

      const response = await supertest(kernel.server)
        .post(`/tables/posts/rows/${rowId}/evaluation`)
        .set('Cookie', actor.cookies)
        .send({ value: 5, field: 'rating' })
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

describe('E2E Table Row Evaluation refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.evaluations.collection().deleteMany({})
  })

  it('quando o mesmo usuario envia seis votos simultaneos na mesma linha, fica no maximo um voto dele', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.EVALUATION)
    const send = (): Promise<supertest.Response> =>
      supertest(kernel.server)
        .post(`/tables/posts/rows/${rowId}/evaluation`)
        .set('Cookie', cookies)
        .send({ value: 5, field: 'nota' })

    const responses = await Promise.all(Array.from({ length: 6 }, send))

    // A request that reads the row after another finished is a later vote, and
    // answers 200; one that read the same list as a winner answers 409.
    const statuses = new Set(responses.map((r) => r.statusCode))
    expect([...statuses].every((code) => code === 200 || code === 409)).toBe(
      true,
    )
    expect(statuses.has(200)).toBe(true)
    // The invariant: one vote per user per row, and no orphan document.
    expect(await stores.evaluations.collection().countDocuments({})).toBe(1)
  })

  it('answers 404 ROW_NOT_FOUND for a row that does not exist and writes nothing', async () => {
    const { cookies } = await seedScoredRow(FIELD_TYPE.EVALUATION)

    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/507f1f77bcf86cd799439011/evaluation')
      .set('Cookie', cookies)
      .send({ value: 5, field: 'nota' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
    expect(await stores.evaluations.collection().countDocuments({})).toBe(0)
  })

  it('answers 400 EVALUATION_FIELD_NOT_FOUND for a field the table does not have', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.EVALUATION)

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/evaluation`)
      .set('Cookie', cookies)
      .send({ ...{ value: 5, field: 'nota' }, field: 'outro' })

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('EVALUATION_FIELD_NOT_FOUND')
    expect(await stores.evaluations.collection().countDocuments({})).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies, rowId } = await seedScoredRow(FIELD_TYPE.EVALUATION)

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/evaluation`)
      .set('Cookie', cookies)
      .send({ value: 6, field: 'nota' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('value')
    expect(await stores.evaluations.collection().countDocuments({})).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR for a malformed row id', async () => {
    const { cookies } = await seedScoredRow(FIELD_TYPE.EVALUATION)

    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/nao-e-um-id/evaluation')
      .set('Cookie', cookies)
      .send({ value: 5, field: 'nota' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and writes nothing', async () => {
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    const { rowId } = await seedScoredRow(
      FIELD_TYPE.EVALUATION,
      viewer.permissions,
    )

    const response = await supertest(kernel.server)
      .post(`/tables/posts/rows/${rowId}/evaluation`)
      .set('Cookie', viewer.cookies)
      .send({ value: 5, field: 'nota' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await stores.evaluations.collection().countDocuments({})).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/tables/posts/rows/507f1f77bcf86cd799439011/evaluation')
      .send({ value: 5, field: 'nota' })

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The rating of the API suite (ROW-08) with two users: the average is of both,
 * the new grade replaces the old one, an out-of-range one is refused and the row in the
 * trash is not rated.
 */
describe('E2E Row Evaluation by two users', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('average of both, replacement, out of range 422 and trash 404', async () => {
    const first = await createAuthenticatedUser()
    const second = await createAuthenticatedUser({
      email: 'segundo-avalia@example.com',
    })
    const table = await provisionTable(first.cookies, 'Avaliacoes')
    await addField(first.cookies, table.slug, {
      name: 'Nota',
      type: 'EVALUATION',
    })
    const row = await addRow(first.cookies, table.slug, { nome: 'avaliar' })
    const trashed = await addRow(first.cookies, table.slug, { nome: 'lixo' })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/${trashed}/archive`)
      .set('Cookie', first.cookies)
      .expect(200)
    const rate = (who: string[], id: string, value: number): supertest.Test =>
      supertest(kernel.server)
        .post(`/tables/${table.slug}/rows/${id}/evaluation`)
        .set('Cookie', who)
        .send({ value, field: 'nota' })

    const alone = await rate(first.cookies, row, 4)
    const both = await rate(second.cookies, row, 2)
    const replaced = await rate(first.cookies, row, 5)
    const below = await rate(first.cookies, row, -10)
    const above = await rate(first.cookies, row, 1e9)
    const onTrash = await rate(first.cookies, trashed, 1)

    expect(alone.body.nota).toEqual({ _average: 4, _count: 1, _userValue: 4 })
    expect(both.body.nota).toMatchObject({ _average: 3, _count: 2 })
    expect(replaced.body.nota).toMatchObject({
      _average: 3.5,
      _count: 2,
      _userValue: 5,
    })
    for (const refused of [below, above]) {
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('VALIDATION_ERROR')
    }
    expect(onTrash.statusCode).toBe(404)
    expect(onTrash.body.code).toBe('ROW_NOT_FOUND')
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Evaluation on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with UPDATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.UPDATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .post(`/tables/canais/rows/${rowId}/evaluation`)
      .set('Cookie', outsider)
      .send({ value: 5, field: 'nota' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
