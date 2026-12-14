import { TABLE_PERMISSION } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import FieldMongoRepository from '#repositories/field/field.mongo.repository'
import type { FieldRepository } from '#repositories/field/field.repository'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addField,
  addRow,
  fieldPutBody,
  provisionTable,
  PUBLIC_FIELD_PERMISSIONS,
} from '#tests/table-api-fixtures'
import {
  fieldPayload,
  seedSampleTable,
  seedTable,
} from '#tests/table-seed-fixtures'

/**
 * `DELETE /tables/:slug/fields/:_id` (permanent removal). The removal
 * rebuilds the table's `_schema` without the field (and with the groups), which the
 * migration had dropped in 03748e49b.
 */
describe('E2E Field Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('only deletes a field already in the trash, and removes the path from the _schema', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedTable({
      owner: user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({ name: 'Extra', slug: 'extra' }),
      ],
    })
    const extra = itemAt(fields, 1)

    const active = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/${extra._id}`)
      .set('Cookie', cookies)
    expect(active.statusCode).toBe(409)
    expect(active.body.code).toBe('FIELD_NOT_ARCHIVED')

    const trashed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${extra._id}/archive`)
      .set('Cookie', cookies)
    expect(trashed.statusCode).toBe(200)

    const deleted = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/${extra._id}`)
      .set('Cookie', cookies)
    expect(deleted.statusCode).toBe(204)

    expect(
      await stores.fields.collection().countDocuments({ _id: extra._id }),
    ).toBe(0)
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?._schema).not.toHaveProperty('extra')
    expect(stored?._schema).toHaveProperty('nome')
    expect(stored?.fields.map(String)).toEqual([String(itemAt(fields, 0)._id)])
  })

  it('puts the field back in the table when deleting its document fails', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedTable({
      owner: user._id,
      fields: [
        fieldPayload({ name: 'Nome', slug: 'nome' }),
        fieldPayload({ name: 'Extra', slug: 'extra' }),
      ],
    })
    const extra = itemAt(fields, 1)

    const trashed = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${extra._id}/archive`)
      .set('Cookie', cookies)
    expect(trashed.statusCode).toBe(200)

    const failing = vi
      .spyOn(
        getInstanceByToken<FieldRepository>(FieldMongoRepository),
        'delete',
      )
      .mockRejectedValueOnce(new Error('delete failed on purpose'))
    const deleted = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/${extra._id}`)
      .set('Cookie', cookies)
    failing.mockRestore()

    expect(deleted.statusCode).toBe(500)
    expect(deleted.body.code).toBe('WORKSPACE_FIELD_DELETE_ERROR')
    expect(
      await stores.fields.collection().countDocuments({ _id: extra._id }),
    ).toBe(1)
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.fields.map(String)).toContain(String(extra._id))

    // The retry finds the field again and finishes the delete.
    const retried = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/${extra._id}`)
      .set('Cookie', cookies)
    expect(retried.statusCode).toBe(204)
  })
})

describe('E2E Field Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 FIELD_NOT_FOUND for an id that does not exist', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/507f1f77bcf86cd799439011`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('FIELD_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the field', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.REMOVE_FIELD,
      ],
    })
    const { table, fields } = await seedSampleTable(owner.user._id, {
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })
    const field = itemAt(fields, 0)
    await stores.fields
      .collection()
      .updateOne(
        { _id: field._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/${field._id}`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(
      await stores.fields.collection().countDocuments({ _id: field._id }),
    ).toBe(1)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .delete(`/tables/${table.slug}/fields/nao-e-um-id`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/tables/my-table/fields/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The field trash cycle of the API suite (FLD-04) over a table created
 * through the route: what the trash turns off, what the restore gives back and what the
 * deletion cleans.
 */
describe('E2E Field trash cycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  const RESTRICTED = {
    list: { kind: 'PUBLIC', group: null },
    form: { kind: 'NOBODY', group: null },
    detail: { kind: 'NOBODY', group: null },
  }
  const NOBODY = {
    list: { kind: 'NOBODY', group: null },
    form: { kind: 'NOBODY', group: null },
    detail: { kind: 'NOBODY', group: null },
  }

  function call(
    method: 'patch' | 'delete' | 'get',
    cookies: string[],
    path: string,
  ): supertest.Test {
    return supertest(kernel.server)[method](path).set('Cookie', cookies)
  }

  it('trash turns off and keeps the configuration, restore brings it back, delete cleans', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Ciclo')
    const field = await addField(cookies, table.slug, {
      name: 'Obrigatorio',
      type: 'TEXT_SHORT',
      required: true,
      showInFilter: true,
      permissions: RESTRICTED,
    })
    const old = await addRow(cookies, table.slug, {
      nome: 'antiga',
      obrigatorio: 'valor-antigo',
    })
    const path = `/tables/${table.slug}/fields/${field._id}`

    const trashed = await call('patch', cookies, `${path}/archive`)
    expect(trashed.statusCode).toBe(200)
    expect(trashed.body).toMatchObject({
      trashed: true,
      required: false,
      showInFilter: false,
      permissions: NOBODY,
    })
    expect(trashed.body.trashedConfig).toBeTruthy()
    const whileTrashed = await call('get', cookies, `/tables/${table.slug}`)
    expect(Object.keys(whileTrashed.body._schema)).toContain('obrigatorio')
    const kept = await call('get', cookies, `/tables/${table.slug}/rows/${old}`)
    expect(kept.body.obrigatorio).toBe('valor-antigo')
    await addRow(cookies, table.slug, { nome: 'sem obrigatorio' })

    const restored = await call('patch', cookies, `${path}/unarchive`)
    expect(restored.statusCode).toBe(200)
    expect(restored.body).toMatchObject({
      trashed: false,
      required: true,
      showInFilter: true,
      permissions: RESTRICTED,
    })

    await call('patch', cookies, `${path}/archive`).expect(200)
    const removed = await call('delete', cookies, path)
    expect(removed.statusCode).toBe(204)
    expect(removed.text).toBe('')
    const after = await call('get', cookies, `/tables/${table.slug}`)
    for (const key of [
      'fieldOrderList',
      'fieldOrderForm',
      'fieldOrderFilter',
      'fieldOrderDetail',
    ])
      expect(after.body[key].map(String), key).not.toContain(field._id)
    expect(Object.keys(after.body._schema)).not.toContain('obrigatorio')
    const gone = await call('get', cookies, path)
    expect(gone.statusCode).toBe(404)
    expect(gone.body.code).toBe('FIELD_NOT_FOUND')

    await addField(cookies, table.slug, {
      name: 'Obrigatorio',
      type: 'TEXT_SHORT',
    })
    const recreated = await call(
      'get',
      cookies,
      `/tables/${table.slug}/rows/${old}`,
    )
    expect(recreated.body.obrigatorio ?? null).toBeNull()
  })

  it('trashing through the PUT and the restore give back the original permissions', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Lixeira Put')
    const field = await addField(cookies, table.slug, {
      name: 'Obrigatorio',
      type: 'TEXT_SHORT',
      required: true,
      showInFilter: true,
      permissions: RESTRICTED,
    })

    const trashed = await supertest(kernel.server)
      .put(`/tables/${table.slug}/fields/${field._id}`)
      .set('Cookie', cookies)
      .send(fieldPutBody(field, { trashed: true }))
    const restored = await call(
      'patch',
      cookies,
      `/tables/${table.slug}/fields/${field._id}/unarchive`,
    )

    expect(trashed.statusCode).toBe(200)
    expect(trashed.body.trashed).toBe(true)
    expect(restored.body.required).toBe(true)
    expect(restored.body.permissions).toEqual(RESTRICTED)
  })

  it('a field in the trash with NOT_EMPTY does not block row creation', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Not Empty')
    const field = await addField(cookies, table.slug, {
      name: 'Obrigatorio',
      type: 'TEXT_SHORT',
      validations: [{ rule: 'NOT_EMPTY', config: {} }],
    })
    await call(
      'patch',
      cookies,
      `/tables/${table.slug}/fields/${field._id}/archive`,
    ).expect(200)

    await addRow(cookies, table.slug, { nome: 'sem ele' })
  })

  it('deletion: active native 409, non-existent group 404, long group 422, malformed id 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Del Neg')
    const fields: Array<{ _id: string; slug: string }> = (
      await call('get', cookies, `/tables/${table.slug}`)
    ).body.fields
    const creator = String(fields.find((item) => item.slug === 'creator')?._id)
    const field = await addField(cookies, table.slug, {
      name: 'Alvo',
      type: 'TEXT_SHORT',
    })
    const base = `/tables/${table.slug}/fields`

    const native = await call('delete', cookies, `${base}/${creator}`)
    const noGroup = await call('delete', cookies, `${base}/${field._id}`).query(
      { group: 'nao-existe' },
    )
    const longGroup = await call(
      'delete',
      cookies,
      `${base}/${field._id}`,
    ).query({ group: 'g'.repeat(256) })
    const malformed = await call('delete', cookies, `${base}/abc`)

    // NATIVE_FIELD_CANNOT_BE_DELETED is only reachable with the native in the trash,
    // which the routes prevent: FIELD_NOT_TRASHED comes first.
    expect(native.statusCode).toBe(409)
    expect(native.body.code).toBe('FIELD_NOT_ARCHIVED')
    expect(noGroup.statusCode).toBe(404)
    expect(noGroup.body.code).toBe('GROUP_NOT_FOUND')
    expect(longGroup.statusCode).toBe(422)
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
  })

  it('deletion through the group branch: a field outside the group 404, active subfield 409', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Del Grupo')
    const root = await addField(cookies, table.slug, {
      name: 'Alvo',
      type: 'TEXT_SHORT',
    })
    await addField(cookies, table.slug, {
      name: 'Grp',
      type: 'FIELD_GROUP',
      multiple: true,
    })
    const sub = await supertest(kernel.server)
      .post(`/tables/${table.slug}/groups/grp/fields`)
      .set('Cookie', cookies)
      .send({
        name: 'Sub',
        type: 'TEXT_SHORT',
        permissions: PUBLIC_FIELD_PERMISSIONS,
      })
      .expect(201)
    const base = `/tables/${table.slug}/fields`

    const missing = await call(
      'delete',
      cookies,
      `${base}/000000000000000000000000`,
    ).query({ group: 'grp' })
    const outside = await call('delete', cookies, `${base}/${root._id}`).query({
      group: 'grp',
    })
    const active = await call(
      'delete',
      cookies,
      `${base}/${sub.body._id}`,
    ).query({ group: 'grp' })

    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('FIELD_NOT_FOUND')
    expect(outside.statusCode).toBe(404)
    expect(outside.body.code).toBe('FIELD_NOT_FOUND')
    expect(active.statusCode).toBe(409)
    expect(active.body.code).toBe('FIELD_NOT_ARCHIVED')
  })
})
