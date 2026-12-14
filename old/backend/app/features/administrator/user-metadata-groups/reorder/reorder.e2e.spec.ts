import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Reorder Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('PATCH /user-metadata-groups/reorder', () => {
    it('writes the position of each group', async () => {
      const { cookies } = await createAuthenticatedUser()
      const first = await seedUserMetadataGroup({
        name: 'A',
        slug: 'a',
        order: 0,
      })
      const second = await seedUserMetadataGroup({
        name: 'B',
        slug: 'b',
        order: 1,
      })

      const response = await supertest(kernel.server)
        .patch('/user-metadata-groups/reorder')
        .set('Cookie', cookies)
        .send({
          items: [
            { _id: first._id, order: 1 },
            { _id: second._id, order: 0 },
          ],
        })

      expect(response.statusCode).toBe(204)
      const list = await supertest(kernel.server)
        .get('/user-metadata-groups')
        .set('Cookie', cookies)
      expect(list.body.map((group: { slug: string }) => group.slug)).toEqual([
        'b',
        'a',
      ])
    })

    it('answers 404 and writes nothing when one id is missing', async () => {
      const { cookies } = await createAuthenticatedUser()
      const first = await seedUserMetadataGroup({
        name: 'A',
        slug: 'a',
        order: 0,
      })

      const response = await supertest(kernel.server)
        .patch('/user-metadata-groups/reorder')
        .set('Cookie', cookies)
        .send({
          items: [
            { _id: first._id, order: 5 },
            { _id: '507f1f77bcf86cd799439011', order: 0 },
          ],
        })

      expect(response.statusCode).toBe(404)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: first._id })
      expect(stored?.order).toBe(0)
    })

    it('answers 403 for an account that is not MASTER', async () => {
      const { cookies } = await createOutsider()

      const response = await supertest(kernel.server)
        .patch('/user-metadata-groups/reorder')
        .set('Cookie', cookies)
        .send({ items: [{ _id: '507f1f77bcf86cd799439011', order: 0 }] })

      expect(response.statusCode).toBe(403)
    })
  })
})
