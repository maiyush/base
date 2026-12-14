import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Fields Update Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('PATCH /user-metadata-groups/:_id/fields/:slug', () => {
    it('edits the field, keeping slug and type', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-metadata-groups/${group._id}/fields/departamento`)
        .set('Cookie', cookies)
        .send({
          name: 'Setor',
          required: true,
          permissions: { selfEdit: true },
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.fields[0]).toMatchObject({
        slug: 'departamento',
        type: FIELD_TYPE.TEXT_SHORT,
        name: 'Setor',
        required: true,
        permissions: { selfEdit: true, visibleInList: false },
      })
    })

    it('answers 404 USER_METADATA_FIELD_NOT_FOUND for a missing field', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-metadata-groups/${group._id}/fields/nada`)
        .set('Cookie', cookies)
        .send({ name: 'X' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_METADATA_FIELD_NOT_FOUND')
    })

    it('answers 403 for an account that is not MASTER and changes nothing', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-metadata-groups/${group._id}/fields/departamento`)
        .set('Cookie', cookies)
        .send({ name: 'Setor' })

      expect(response.statusCode).toBe(403)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.fields[0]?.name).toBe('Departamento')
    })
  })
})
