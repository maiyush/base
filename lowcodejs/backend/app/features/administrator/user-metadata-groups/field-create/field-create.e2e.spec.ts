import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Fields Create Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('POST /user-metadata-groups/:_id/fields', () => {
    it('adds the field with a key slug and the defaults', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .post(`/user-metadata-groups/${group._id}/fields`)
        .set('Cookie', cookies)
        .send({
          name: 'CPF do titular',
          type: FIELD_TYPE.TEXT_SHORT,
          format: FIELD_FORMAT.CPF,
          required: true,
        })

      expect(response.statusCode).toBe(201)
      expect(response.body.fields).toHaveLength(2)
      expect(response.body.fields[1]).toMatchObject({
        slug: 'cpf_do_titular',
        type: FIELD_TYPE.TEXT_SHORT,
        format: FIELD_FORMAT.CPF,
        required: true,
        permissions: { selfEdit: false, visibleInList: false },
      })
    })

    it('answers 400 INVALID_PARAMETERS for a type that cannot live in a user', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .post(`/user-metadata-groups/${group._id}/fields`)
        .set('Cookie', cookies)
        .send({ name: 'Pai', type: FIELD_TYPE.RELATIONSHIP })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('INVALID_PARAMETERS')
    })

    it('answers 409 for a name already in the group', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .post(`/user-metadata-groups/${group._id}/fields`)
        .set('Cookie', cookies)
        .send({ name: 'Departamento', type: FIELD_TYPE.TEXT_SHORT })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_METADATA_FIELD_ALREADY_EXISTS')
    })

    it('answers 403 for an account that is not MASTER', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .post(`/user-metadata-groups/${group._id}/fields`)
        .set('Cookie', cookies)
        .send({ name: 'CPF', type: FIELD_TYPE.TEXT_SHORT })

      expect(response.statusCode).toBe(403)
    })
  })
})
