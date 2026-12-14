import { TABLE_PERMISSION, TABLE_PROFILE } from '@lowcodejs/shared'
import type { Table } from '@lowcodejs/shared'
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
  addRow,
  allTypesRow,
  provisionAllTypesTable,
  provisionVisibilityTable,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import {
  fieldPayload,
  grantGroup,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * The form draft (`PATCH /rows/auto-save`): without `_id` creates the row with
 * `draftAt`, with `_id` updates the same one. `draftAt` was not in the
 * Mongoose schema (`strict` silently discarded it) and now really exists —
 * it is what the UI uses to tell a draft from a saved record.
 */
describe('E2E Row Auto-Save Controller', () => {
  let cookies: string[] = []
  let userId = ''
  let table: Table

  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    const auth = await createAuthenticatedUser()
    cookies = auth.cookies
    userId = auth.user._id.toString()
    ;({ table } = await seedTable({
      owner: auth.user._id,
      fields: [
        fieldPayload({ name: 'Titulo', slug: 'titulo', required: true }),
        fieldPayload({ name: 'Obs', slug: 'obs' }),
      ],
    }))
  })

  it('creates the draft without requiring the required ones, and then updates it by _id', async () => {
    // A partial draft: `titulo` is required and does not come.
    const draft = await supertest(kernel.server)
      .patch('/tables/products/rows/auto-save')
      .set('Cookie', cookies)
      .send({ obs: 'digitando...' })
    expect(draft.statusCode).toBe(201)
    const rowId = String(draft.body._id)
    expect(rowId).toMatch(/^[0-9a-f]{24}$/)

    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    expect(stored?.obs).toBe('digitando...')
    expect(stored?.draftAt).toBeInstanceOf(Date)

    const again = await supertest(kernel.server)
      .patch(`/tables/products/rows/auto-save?_id=${rowId}`)
      .set('Cookie', cookies)
      .send({ obs: 'ainda digitando', titulo: 'Pronto' })
    expect(again.statusCode).toBe(201)
    expect(String(again.body._id)).toBe(rowId)

    const updated = await rows.findOne({ _id: rowId })
    expect(updated?.obs).toBe('ainda digitando')
    expect(updated?.titulo).toBe('Pronto')
    expect(await rows.countDocuments({})).toBe(1)
  })

  it('the draft is born with creator and updater, and publishing through the PUT preserves the creator', async () => {
    // The authenticated record is born here and is published by `update`, which
    // does not touch `creator` on purpose. Without storing it in the draft, the
    // Creator column stayed empty forever.
    const draft = await supertest(kernel.server)
      .patch('/tables/products/rows/auto-save')
      .set('Cookie', cookies)
      .send({ obs: 'digitando...' })
    expect(draft.statusCode).toBe(201)
    const rowId = String(draft.body._id)

    const rows = await rowCollection(table)
    const stored = await rows.findOne({ _id: rowId })
    expect(String(stored?.creator)).toBe(userId)
    expect(String(stored?.updater)).toBe(userId)

    const published = await supertest(kernel.server)
      .put(`/tables/products/rows/${rowId}`)
      .set('Cookie', cookies)
      .send({ titulo: 'Pronto', obs: 'digitando...' })
    expect(published.statusCode).toBe(200)

    const after = await rows.findOne({ _id: rowId })
    expect(String(after?.creator)).toBe(userId)
    expect(after?.draftAt).toBeNull()
  })

  it('does not touch a published record: 409 and the record stays published and intact', async () => {
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ titulo: 'Publicado' })
    expect(created.statusCode).toBe(201)
    const rowId = String(created.body._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/auto-save?_id=${rowId}`)
      .set('Cookie', cookies)
      .send({ titulo: 'Edicao cancelada' })
    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('ROW_NOT_DRAFT')

    const stored = await (await rowCollection(table)).findOne({ _id: rowId })
    expect(stored?.titulo).toBe('Publicado')
    expect(stored?.status).not.toBe('draft')
  })

  it('requires authentication', async () => {
    const response = await supertest(kernel.server)
      .patch('/tables/products/rows/auto-save')
      .send({ obs: 'x' })
    expect(response.statusCode).toBe(401)
  })

  /**
   * The route requires CREATE_ROW, which is what creating needs. With `?_id=` it edits
   * an existing row: whoever could only create overwrote -- and unpublished --
   * anyone's record.
   */
  it('with _id requires UPDATE_ROW, not only CREATE_ROW', async () => {
    const creatorValue = await createAuthenticatedUserInGroup({
      groupSlug: 'so-cria',
      groupName: 'So cria',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ],
      email: 'so-cria@lowcodejs.test',
    })
    await grantGroup(table._id, 'so-cria', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
    ])

    const alheia = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', cookies)
      .send({ titulo: 'Do MASTER' })
    expect(alheia.statusCode).toBe(201)

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/auto-save?_id=${alheia.body._id}`)
      .set('Cookie', creatorValue.cookies)
      .send({ titulo: 'Sobrescrito' })

    expect(response.statusCode).toBe(403)
    const stored = await (
      await rowCollection(table)
    ).findOne({
      _id: String(alheia.body._id),
    })
    expect(stored?.titulo).toBe('Do MASTER')
  })

  it('the draft shows up in the listing', async () => {
    const draft = await supertest(kernel.server)
      .patch('/tables/products/rows/auto-save')
      .set('Cookie', cookies)
      .send({ obs: 'rascunho listado' })
    expect(draft.statusCode).toBe(201)

    const listed = await supertest(kernel.server)
      .get('/tables/products/rows/paginated')
      .query({ search: 'rascunho listado' })
      .set('Cookie', cookies)

    expect(listed.statusCode).toBe(200)
    expect(listed.body.data.map((row: { _id: string }) => row._id)).toContain(
      draft.body._id,
    )
  })

  it('CONTRIBUTOR does not save a foreign draft: 403 OWN_ROW_ONLY', async () => {
    const contributor = await createAuthenticatedUserInGroup({
      groupSlug: 'contribui',
      groupName: 'Contribui',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ],
      email: 'contribui@lowcodejs.test',
    })
    await stores.tables.collection().updateOne(
      { _id: table._id },
      {
        $set: {
          members: [
            {
              user: contributor.user._id,
              profile: TABLE_PROFILE.CONTRIBUTOR,
            },
          ],
        },
      },
    )
    const draft = await supertest(kernel.server)
      .patch('/tables/products/rows/auto-save')
      .set('Cookie', cookies)
      .send({ obs: 'do dono' })

    const response = await supertest(kernel.server)
      .patch(`/tables/products/rows/auto-save?_id=${draft.body._id}`)
      .set('Cookie', contributor.cookies)
      .send({ obs: 'alheio' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
  })

  it('non-existent, malformed, trashed id, invalid value and status in the body are refused', async () => {
    const allTypes = await provisionAllTypesTable(cookies)
    const draft = await supertest(kernel.server)
      .patch(`/tables/${allTypes.slug}/rows/auto-save`)
      .set('Cookie', cookies)
      .send({ texto: 'vai para a lixeira' })
    await supertest(kernel.server)
      .patch(`/tables/${allTypes.slug}/rows/${draft.body._id}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const save = (
      query: Record<string, string>,
      body: Record<string, unknown>,
    ): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/${allTypes.slug}/rows/auto-save`)
        .query(query)
        .set('Cookie', cookies)
        .send(body)

    const missing = await save({ _id: '6a0000000000000000000000' }, {})
    const malformed = await save({ _id: 'abc' }, { texto: 'x' })
    const trashed = await save({ _id: draft.body._id }, { texto: 'x' })
    const notInteger = await save({}, { inteiro: 'abc' })
    const status = await save({}, { status: 'x' })

    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('ROW_NOT_FOUND')
    expect(trashed.statusCode).toBe(404)
    expect(trashed.body.code).toBe('ROW_NOT_FOUND')
    for (const refused of [malformed, notInteger, status]) {
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('VALIDATION_ERROR')
    }
  })
})

/**
 * The draft under field visibility (FLD-09): discards the field without a
 * form and filters the response.
 */
describe('E2E Row Auto-Save field visibility', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('discards the field without a form and filters the response', async () => {
    const { cookies } = await createAuthenticatedUser()
    const vis = await provisionVisibilityTable(cookies)

    const draft = await supertest(kernel.server)
      .patch(`/tables/${vis.slug}/rows/auto-save`)
      .set('Cookie', vis.custom.cookies)
      .send({ nome: 'rascunho', sigilo: 's2', interno: 'i2' })
    const stored = await supertest(kernel.server)
      .get(`/tables/${vis.slug}/rows/${draft.body._id}`)
      .set('Cookie', cookies)

    expect(draft.statusCode).toBe(201)
    expect(draft.body.sigilo).toBeUndefined()
    expect(draft.body.interno).toBeUndefined()
    expect(stored.body.interno ?? null).toBeNull()
  })
})

/**
 * The draft does not require the field rules (FLD-07b): accepts a repeated e-mail, and
 * publishing through the PUT requires IS_UNIQUE.
 */
describe('E2E Row Auto-Save skips field rules', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('accepts a repeated e-mail in the draft and the publishing PUT enforces IS_UNIQUE', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionAllTypesTable(cookies)
    const email = 'repetido@teste.local'
    await addRow(cookies, table.slug, allTypesRow({ email }))

    const draft = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/rows/auto-save`)
      .set('Cookie', cookies)
      .send({ nome: 'Rascunho', email })
    const published = await supertest(kernel.server)
      .put(`/tables/${table.slug}/rows/${draft.body._id}`)
      .set('Cookie', cookies)
      .send({ nome: 'Rascunho', email })

    expect(draft.statusCode).toBe(201)
    expect(String(draft.body.status).toLowerCase()).toBe('draft')
    expect(published.statusCode).toBe(422)
    expect(published.body.errors.email).toBeTruthy()
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Auto-save on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with CREATE_ROW outside the private channel', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.CREATE_ROW,
    ])

    const response = await supertest(kernel.server)
      .patch(`/tables/canais/rows/auto-save?_id=${rowId}`)
      .set('Cookie', outsider)
      .send({ nome: 'Invasor' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
