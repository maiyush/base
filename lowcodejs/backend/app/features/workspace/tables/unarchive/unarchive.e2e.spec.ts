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
import { stores } from '#tests/stores-fixtures'
import { seedSampleTable } from '#tests/table-seed-fixtures'

describe('E2E Table Remove From Trash Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('PATCH /tables/:slug/unarchive', () => {
    it('must restore the table from the trash successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedSampleTable(user._id, { trashed: true })

      const response = await supertest(kernel.server)
        .patch(`/tables/${table.slug}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(false)
      expect(response.body.trashedAt).toBeNull()
    })
  })
})

describe('E2E Table Remove From Trash refusals', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  it('answers 409 NOT_TRASHED for an active table', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const { table } = await seedSampleTable(user._id)

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/unarchive`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('TABLE_NOT_ARCHIVED')
  })

  it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .patch('/tables/nao-existe/unarchive')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps it in the trash', async () => {
    const owner = await createAuthenticatedUser()
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.UPDATE_TABLE,
      ],
    })
    const { table } = await seedSampleTable(owner.user._id, {
      trashed: true,
      permissions: groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    })

    const response = await supertest(kernel.server)
      .patch(`/tables/${table.slug}/unarchive`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const stored = await stores.tables.collection().findOne({ _id: table._id })
    expect(stored?.trashed).toBe(true)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).patch(
      '/tables/my-table/unarchive',
    )

    expect(response.statusCode).toBe(401)
  })
})
