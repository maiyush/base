import { SETTING_TEST_TARGET } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * "Testar conexao" over what is saved. The suite runs with the local driver:
 * the storage path writes and deletes a real file in
 * `_storage/`. The e-mail path talks to SMTP and stays in the unit.
 */
describe('E2E Setting Test Connection Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  describe('POST /setting/test-connection', () => {
    it('the saved storage writes and deletes the test file', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-connection')
        .set('Cookie', cookies)
        .send({ target: SETTING_TEST_TARGET.STORAGE })

      expect(response.statusCode).toBe(200)
      expect(response.body.success).toBe(true)
    })

    it('422 for a target that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/setting/test-connection')
        .set('Cookie', cookies)
        .send({ target: 'FTP' })

      expect(response.statusCode).toBe(422)
    })

    it('403 for whoever does not have MANAGE_SETTINGS', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .post('/setting/test-connection')
        .set('Cookie', outsider.cookies)
        .send({ target: SETTING_TEST_TARGET.STORAGE })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/setting/test-connection')
        .send({ target: SETTING_TEST_TARGET.STORAGE })

      expect(response.statusCode).toBe(401)
    })
  })
})
