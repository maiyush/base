import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group List Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('GET /user-metadata-groups', () => {
    it('lists the live groups by position for any signed-in account', async () => {
      const { cookies } = await createOutsider()
      await seedUserMetadataGroup({ name: 'B', slug: 'b', order: 1 })
      await seedUserMetadataGroup({ name: 'A', slug: 'a', order: 0 })
      await seedUserMetadataGroup({ name: 'Lixo', slug: 'lixo', trashed: true })

      const response = await supertest(kernel.server)
        .get('/user-metadata-groups')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(
        response.body.map((group: { slug: string }) => group.slug),
      ).toEqual(['a', 'b'])
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/user-metadata-groups',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
