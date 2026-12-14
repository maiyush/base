import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedKanbanTable } from '#tests/table-seed-fixtures'

describe('E2E AI Access Revoke Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  async function createAccess(cookies: string[]): Promise<string> {
    const created = await supertest(kernel.server)
      .post('/tables/quadro/ai-access')
      .set('Cookie', cookies)
      .send({ label: 'Claude no board', expiresInDays: 30 })
    expect(created.statusCode).toBe(201)
    return String(created.body._id)
  }

  describe('DELETE /tables/:slug/ai-access/:_id', () => {
    it('revoga a credencial', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const accessId = await createAccess(cookies)

      const response = await supertest(kernel.server)
        .delete(`/tables/quadro/ai-access/${accessId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      const stored = await stores.aiAccesses
        .collection()
        .findOne({ _id: accessId })
      expect(stored?.revokedAt).toBeInstanceOf(Date)
    })

    it('404 RESOURCE_NOT_FOUND for a credential of another account', async () => {
      const owner = await createAuthenticatedUser()
      await seedKanbanTable(owner.user._id)
      const accessId = await createAccess(owner.cookies)
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .delete(`/tables/quadro/ai-access/${accessId}`)
        .set('Cookie', other.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('RESOURCE_NOT_FOUND')
      const stored = await stores.aiAccesses
        .collection()
        .findOne({ _id: accessId })
      expect(stored?.revokedAt).toBeNull()
    })

    // One answer for missing, foreign and already revoked: the route never
    // confirms a key the caller cannot manage, and the lifecycle refusal of a
    // second revoke is this same 404, not a 409.
    it('answers a second revoke with the missing-key 404 and keeps the first date', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const accessId = await createAccess(cookies)
      await supertest(kernel.server)
        .delete(`/tables/quadro/ai-access/${accessId}`)
        .set('Cookie', cookies)
      const first = await stores.aiAccesses
        .collection()
        .findOne({ _id: accessId })

      const again = await supertest(kernel.server)
        .delete(`/tables/quadro/ai-access/${accessId}`)
        .set('Cookie', cookies)
      const missing = await supertest(kernel.server)
        .delete('/tables/quadro/ai-access/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(again.statusCode).toBe(404)
      expect(again.body).toEqual(missing.body)
      const stored = await stores.aiAccesses
        .collection()
        .findOne({ _id: accessId })
      expect(stored?.revokedAt).toEqual(first?.revokedAt)
    })

    it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer without UPDATE_ROW and keeps the key', async () => {
      const owner = await createAuthenticatedUser()
      const { table } = await seedKanbanTable(owner.user._id)
      const accessId = await createAccess(owner.cookies)
      const viewer = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR',
        groupName: 'Leitor',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
      })
      await stores.tables.collection().updateOne(
        { _id: table._id },
        {
          $set: {
            permissions: groupBinding(viewer.groupId, [
              TABLE_PERMISSION.VIEW_TABLE,
            ]),
          },
        },
      )

      const response = await supertest(kernel.server)
        .delete(`/tables/quadro/ai-access/${accessId}`)
        .set('Cookie', viewer.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
      const stored = await stores.aiAccesses
        .collection()
        .findOne({ _id: accessId })
      expect(stored?.revokedAt).toBeNull()
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .delete('/tables/quadro/ai-access/nao-e-um-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('_id')
    })

    it('404 RESOURCE_NOT_FOUND for a non-existent credential', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)

      const response = await supertest(kernel.server)
        .delete('/tables/quadro/ai-access/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('RESOURCE_NOT_FOUND')
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .delete('/tables/quadro/ai-access/507f1f77bcf86cd799439011')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).delete(
        '/tables/quadro/ai-access/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
