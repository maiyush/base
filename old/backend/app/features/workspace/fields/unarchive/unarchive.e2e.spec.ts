import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  FieldPresets,
} from '@lowcodejs/shared'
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
import {
  fieldPayload,
  seedSampleTable,
  seedTable,
} from '#tests/table-seed-fixtures'

describe('E2E Table Field Remove From Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('PATCH /tables/:slug/fields/:_id/unarchive', () => {
    it('must restore the field from the trash successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table, fields } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({
            name: 'My Field',
            slug: 'my-field',
            type: FIELD_TYPE.TEXT_SHORT,
            trashed: true,
            trashedAt: new Date(),
          }),
        ],
        name: 'My Table',
        slug: 'my-table',
        description: 'My description',
      })
      const field = itemAt(fields, 0)

      const response = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${field._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(false)
      expect(response.body.trashedAt).toBeNull()
    })

    /**
     * The trash turns off permissions, filter and requiredness, and the restore
     * turned everything back on as PUBLIC with a filter: the restricted field left the trash
     * open to everyone.
     */
    it('restoring gives back the configuration the field had', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedTable({
        owner: user._id,
        fields: [
          fieldPayload({ name: 'Nome', slug: 'nome' }),
          fieldPayload({
            name: 'Salario',
            slug: 'salario',
            type: FIELD_TYPE.TEXT_SHORT,
            required: true,
            showInFilter: false,
            // Hidden in the list, visible in the form and in the detail.
            permissions: FieldPresets.permissions(false, true, true),
          }),
        ],
        slug: 'folha',
        name: 'Folha',
      })
      const salary = itemAt(fields, 1)

      const trashed = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${salary._id}/archive`)
        .set('Cookie', cookies)
      expect(trashed.statusCode).toBe(200)

      const restored = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/fields/${salary._id}/unarchive`)
        .set('Cookie', cookies)

      expect(restored.statusCode).toBe(200)
      expect(restored.body.required).toBe(true)
      expect(restored.body.showInFilter).toBe(false)
      expect(restored.body.permissions.list.kind).toBe(PERMISSION_TARGET.NOBODY)
      expect(restored.body.permissions.form.kind).toBe(PERMISSION_TARGET.PUBLIC)
    })
  })
})

describe('E2E Field Remove From Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 NOT_TRASHED for an active field', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table, fields } = await seedSampleTable(user._id)
    const field = itemAt(fields, 0)

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${field._id}/unarchive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('FIELD_NOT_ARCHIVED')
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
    await stores.fields
      .collection()
      .updateOne(
        { _id: foreignField._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const foreign = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${foreignField._id}/unarchive`)
      .set('Cookie', cookies)
    const missing = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/507f1f77bcf86cd799439011/unarchive`)
      .set('Cookie', cookies)

    expect(foreign.statusCode).toBe(404)
    expect(foreign.body.code).toBe('FIELD_NOT_FOUND')
    expect(missing.body).toEqual(foreign.body)
    const stored = await stores.fields
      .collection()
      .findOne({ _id: foreignField._id })
    expect(stored?.trashed).toBe(true)
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps it in the trash', async () => {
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
    await stores.fields
      .collection()
      .updateOne(
        { _id: field._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/${field._id}/unarchive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.fields.collection().findOne({ _id: field._id })
    expect(stored?.trashed).toBe(true)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/tables/my-table/fields/507f1f77bcf86cd799439011/unarchive',
    )

    expect(response.statusCode).toBe(401)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/fields/abc/unarchive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })
})
