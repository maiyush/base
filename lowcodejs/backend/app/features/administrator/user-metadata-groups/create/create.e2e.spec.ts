import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Create Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('POST /user-metadata-groups', () => {
    it('creates the group last, with the slug derived from the name', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedUserMetadataGroup({ name: 'RH', slug: 'rh', order: 0 })

      const response = await supertest(kernel.server)
        .post('/user-metadata-groups')
        .set('Cookie', cookies)
        .send({ name: 'Dados funcionais', description: 'Vínculo' })

      expect(response.statusCode).toBe(201)
      expect(response.body).toMatchObject({
        slug: 'dados-funcionais',
        name: 'Dados funcionais',
        order: 1,
        active: true,
        fields: [],
      })
      expect(
        await stores.userMetadataGroups.collection().countDocuments({}),
      ).toBe(2)
    })

    it('answers 409 USER_METADATA_GROUP_ALREADY_EXISTS for a slug in use and writes nothing', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .post('/user-metadata-groups')
        .set('Cookie', cookies)
        .send({ name: 'Dados Funcionais' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_METADATA_GROUP_ALREADY_EXISTS')
      expect(response.body.errors).toHaveProperty('name')
      expect(
        await stores.userMetadataGroups.collection().countDocuments({}),
      ).toBe(1)
    })

    it('when six simultaneous requests create the same group, one creates and the others get 409', async () => {
      const { cookies } = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/user-metadata-groups')
          .set('Cookie', cookies)
          .send({ name: 'Corrida', description: null })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        await stores.userMetadataGroups
          .collection()
          .countDocuments({ slug: 'corrida' }),
      ).toBe(1)
    })

    it('answers 422 VALIDATION_ERROR naming the field', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/user-metadata-groups')
        .set('Cookie', cookies)
        .send({ description: 'sem nome' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(response.body.errors).toHaveProperty('name')
    })

    it('answers 403 for an account that is not MASTER and writes nothing', async () => {
      const { cookies } = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/user-metadata-groups')
        .set('Cookie', cookies)
        .send({ name: 'Dados funcionais' })

      expect(response.statusCode).toBe(403)
      expect(
        await stores.userMetadataGroups.collection().countDocuments({}),
      ).toBe(0)
    })
  })
})
