import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addField, provisionTable } from '#tests/table-api-fixtures'
import {
  fieldPayload,
  seedSampleTable,
  seedTable,
  seedTableWithGroup,
} from '#tests/table-seed-fixtures'

describe('E2E Table Field Send To Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('PATCH /tables/:slug/fields/:_id/archive', () => {
    it('must send the field to the trash successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedSampleTable(user._id)
      const field = itemAt(fields, 0)

      const response = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${field._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
      expect(response.body.trashedAt).toBeDefined()
    })
  })
  it('sending a root field to the trash preserves the content of the group items', async () => {
    // The _schema was rebuilt without the table's groups and every FIELD_GROUP
    // stayed with an empty schema in the document. The ModelBuilder repairs it from
    // the group's fields when building the store — this test is the guard that
    // the group item stays whole after touching a root field.
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedTableWithGroup({
      owner: user._id,
      slug: 'com-grupo',
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({ name: 'Extra', slug: 'extra' }),
      ],
      group: {
        slug: 'itens',
        name: 'Itens',
        fields: [fieldPayload({ name: 'Descrição', slug: 'descricao' })],
      },
    })

    const created = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', cookies)
      .send({ nome: 'Um', itens: [{ descricao: 'primeiro' }] })
    expect(created.statusCode).toBe(201)

    const trashed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${itemAt(fields, 1)._id}/archive`)
      .set('Cookie', cookies)
    expect(trashed.statusCode).toBe(200)

    const added = await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows/${created.body._id}/groups/itens`)
      .set('Cookie', cookies)
      .send({ descricao: 'segundo' })
    expect(added.statusCode).toBe(201)

    const shown = await supertest(kernel.server)
      .get(`/tables/${table.slug}/rows/${created.body._id}`)
      .set('Cookie', cookies)
    expect(shown.statusCode).toBe(200)
    expect(
      shown.body.itens.map((item: { descricao: string }) => item.descricao),
    ).toEqual(['primeiro', 'segundo'])
  })
})

describe('E2E Field Send To Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers a second trash with 409 ALREADY_TRASHED and keeps the first date', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedSampleTable(user._id)
    const field = itemAt(fields, 0)
    const trash = (): supertest.Test =>
      supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${field._id}/archive`)
        .set('Cookie', cookies)

    expect((await trash()).statusCode).toBe(200)
    const first = await stores.fields.collection().findOne({ _id: field._id })
    const again = await trash()

    expect(again.statusCode).toBe(409)
    expect(again.body.code).toBe('FIELD_ALREADY_ARCHIVED')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.trashedAt).toEqual(first?.trashedAt)
  })

  it('answers a missing id and a field of another table with the same 404', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)
    const other = await seedTable({
      owner: user._id,
      slug: 'outra',
      fields: [fieldPayload({ name: 'Alheio', slug: 'alheio' })],
    })
    const foreignField = itemAt(other.fields, 0)

    const foreign = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${foreignField._id}/archive`)
      .set('Cookie', cookies)
    const missing = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/507f1f77bcf86cd799439011/archive`)
      .set('Cookie', cookies)

    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('FIELD_NOT_FOUND')
    expect(missing.body).toEqual(foreign.body)
    const stored = await stores.fields
      .collection()
      .findOne({ _id: foreignField._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the field', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_FIELD,
      ],
    })
    const { table, fields } = await seedSampleTable(owner.user._id, {
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })
    const field = itemAt(fields, 0)

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${field._id}/archive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.trashed).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/nao-e-um-id/archive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/tables/my-table/fields/507f1f77bcf86cd799439011/archive',
    )

    expect(response.statusCode).toBe(401)
  })

  it('a native answers 403 NATIVE_FIELD_CANNOT_BE_TRASHED and a locked one 403 FIELD_LOCKED', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Trash Neg')
    const fields: Array<{ _id: string; slug: string }> = (
      await supertest(kernel.server)
        .get(`/tables/${table.slug}`)
        .set('Cookie', cookies)
    ).body.fields
    const creator = String(
      fields.find((field) => field.slug === 'creator')?._id,
    )
    const locked = await addField(cookies, table.slug, {
      name: 'Trava',
      type: 'TEXT_SHORT',
      locked: true,
    })

    const native = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${creator}/archive`)
      .set('Cookie', cookies)
    const lockedTrash = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${locked._id}/archive`)
      .set('Cookie', cookies)

    expect(native.statusCode).toBe(403)
    expect(native.body.code).toBe('NATIVE_FIELD_CANNOT_BE_TRASHED')
    expect(lockedTrash.statusCode).toBe(403)
    expect(lockedTrash.body.code).toBe('FIELD_LOCKED')
  })
})
