import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Setting Public Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  describe('GET /setting/public', () => {
    it('must return defaults without authentication when the document does not exist', async () => {
      const response = await supertest(kernel.server).get('/setting/public')

      expect(response.statusCode).toBe(200)
      expect(response.body).toEqual({
        SYSTEM_NAME: 'LowCodeJs',
        SYSTEM_DESCRIPTION: 'Plataforma Oficial',
        LOGO_SMALL_URL: null,
        LOGO_LARGE_URL: null,
        LOGO_SMALL_DARK_URL: null,
        LOGO_LARGE_DARK_URL: null,
        LOGIN_BACKGROUND_URL: null,
        AI_ASSISTANT_ENABLED: false,
        CHAT_HISTORY_ENABLED: false,
        SETUP_COMPLETED: false,
        SETUP_CURRENT_STEP: null,
        TEMPLATE: 'default',
        TEMPLATE_VERSION: '1.0.0',
        TEMPLATE_PRIMARY_COLOR: null,
        TEMPLATE_RADIUS: null,
        TEMPLATE_FONT_SANS: null,
      })
    })

    it('must return persisted settings without authentication', async () => {
      await stores.settings.create({
        SYSTEM_NAME: 'RTVE',
        SYSTEM_DESCRIPTION: 'Plataforma RTVE',
        LOGO_SMALL_URL: '/storage/logo-small.webp',
        LOGO_LARGE_URL: '/storage/logo-large.webp',
        AI_ASSISTANT_ENABLED: true,
        SETUP_COMPLETED: true,
        SETUP_CURRENT_STEP: null,
        OPENAI_API_KEY: 'sk-secret',
        EMAIL_PROVIDER_PASSWORD: 'super-secret',
        STORAGE_SECRET_KEY: 'aws-secret',
      })

      const response = await supertest(kernel.server).get('/setting/public')

      expect(response.statusCode).toBe(200)
      expect(response.body.SYSTEM_NAME).toBe('RTVE')
      expect(response.body.SYSTEM_DESCRIPTION).toBe('Plataforma RTVE')
      expect(response.body.LOGO_SMALL_URL).toBe('/storage/logo-small.webp')
      expect(response.body.LOGO_LARGE_URL).toBe('/storage/logo-large.webp')
      expect(response.body.AI_ASSISTANT_ENABLED).toBe(true)
      expect(response.body.SETUP_COMPLETED).toBe(true)
      expect(response.body.SETUP_CURRENT_STEP).toBeNull()
    })

    it('must not expose sensitive fields', async () => {
      await stores.settings.create({
        SYSTEM_NAME: 'RTVE',
        OPENAI_API_KEY: 'sk-secret',
        EMAIL_PROVIDER_PASSWORD: 'super-secret',
        STORAGE_SECRET_KEY: 'aws-secret',
        STORAGE_ACCESS_KEY: 'aws-access',
      })

      const response = await supertest(kernel.server).get('/setting/public')

      expect(response.statusCode).toBe(200)
      expect(response.body).not.toHaveProperty('OPENAI_API_KEY')
      expect(response.body).not.toHaveProperty('EMAIL_PROVIDER_PASSWORD')
      expect(response.body).not.toHaveProperty('EMAIL_PROVIDER_USER')
      expect(response.body).not.toHaveProperty('EMAIL_PROVIDER_HOST')
      expect(response.body).not.toHaveProperty('STORAGE_SECRET_KEY')
      expect(response.body).not.toHaveProperty('STORAGE_ACCESS_KEY')
      expect(response.body).not.toHaveProperty('STORAGE_BUCKET')
      expect(response.body).not.toHaveProperty('STORAGE_ENDPOINT')
    })
  })
})
