import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import SettingService from '#services/setting/setting.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

/** What the document keeps and the route must never publish to everyone. */
const CONFIGURED = {
  STORAGE_ENDPOINT: 'https://s3.exemplo.com',
  STORAGE_BUCKET: 'bucket-privado',
  STORAGE_ACCESS_KEY: 'AKIA-EXEMPLO',
  STORAGE_SECRET_KEY: 'segredo-do-s3',
  EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
  EMAIL_PROVIDER_PORT: 587,
  EMAIL_PROVIDER_USER: 'smtp@exemplo.com',
  EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
  MCP_SERVER_URL: 'https://mcp.exemplo.com',
  MCP_SERVER_TOKEN: 'token-do-mcp',
  LLM_API_KEY: 'chave-do-llm',
  LLM_BASE_URL: 'http://127.0.0.1:11434/v1',
  REPOSITORY_URL: 'https://api.exemplo.com',
  OPENAI_API_KEY: 'chave-do-llm',
}

/** A credential is write-only: it comes in through the PUT, never comes back through the GET. */
const SECRET_KEYS = [
  'STORAGE_ACCESS_KEY',
  'STORAGE_SECRET_KEY',
  'EMAIL_PROVIDER_PASSWORD',
  'MCP_SERVER_TOKEN',
  'LLM_API_KEY',
  'OPENAI_API_KEY',
]

/**
 * Stores the configuration in the instance document, creating it if needed.
 *
 * `upsert` is not a detail: the document is born **on the first read** - the
 * service's `current()` creates it with `findOneAndUpdate(..., upsert: true)` -, and
 * the arrangement runs before any `GET`. Without the `upsert`, the `updateOne` matched
 * zero documents and wrote nothing, silently: the spec went on and measured an
 * empty document, created later by the request itself.
 */
async function configure(): Promise<void> {
  await stores.settings
    .collection()
    .updateOne({ workspace: null }, { $set: CONFIGURED }, { upsert: true })
}

describe('E2E Setting Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  describe('GET /setting', () => {
    it('must return the settings successfully (authenticated)', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).toBeDefined()
    })

    // The body is an allowlist: whatever the document gains later only comes out of here if
    // someone writes it in one of the lists.
    it('does not return infrastructure nor credential without MANAGE_SETTINGS', async () => {
      await createAuthenticatedUser()
      await configure()

      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR',
        groupName: 'Leitor',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_TOOLS],
      })

      const response = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', actor.cookies)

      expect(response.statusCode).toBe(200)
      for (const key of Object.keys(CONFIGURED)) {
        expect(response.body).not.toHaveProperty(key)
      }

      // What the route exists to serve keeps coming out.
      expect(response.body.SYSTEM_NAME).toBeDefined()
      expect(response.body.PAGINATION_PER_PAGE).toBeDefined()
      expect(Array.isArray(response.body.FILE_UPLOAD_ACCEPTED)).toBe(true)
    })

    // C22: the real value came back to whoever has MANAGE_SETTINGS, the form
    // pre-filled it and the SSR serialized it into the HTML.
    it('never returns the credential value, not even to whoever administers', async () => {
      const master = await createAuthenticatedUser()
      await configure()

      const response = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(200)
      for (const key of SECRET_KEYS) {
        expect(response.body).not.toHaveProperty(key)
      }

      expect(response.body.SECRETS_CONFIGURED).toEqual({
        STORAGE_ACCESS_KEY: true,
        STORAGE_SECRET_KEY: true,
        EMAIL_PROVIDER_PASSWORD: true,
        MCP_SERVER_TOKEN: true,
        LLM_API_KEY: true,
        OPENAI_API_KEY: true,
      })
    })

    it('does not return the credentials map without MANAGE_SETTINGS', async () => {
      await createAuthenticatedUser()
      await configure()

      const actor = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR',
        groupName: 'Leitor',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_TOOLS],
      })

      const response = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', actor.cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).not.toHaveProperty('SECRETS_CONFIGURED')
    })

    it('returns the environment infrastructure to whoever administers', async () => {
      const master = await createAuthenticatedUser()
      await configure()

      const response = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', master.cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.STORAGE_ENDPOINT).toBe(CONFIGURED.STORAGE_ENDPOINT)
      expect(response.body.EMAIL_PROVIDER_HOST).toBe(
        CONFIGURED.EMAIL_PROVIDER_HOST,
      )
      expect(response.body.MCP_SERVER_URL).toBe(CONFIGURED.MCP_SERVER_URL)
      expect(response.body.REPOSITORY_URL).toBe(CONFIGURED.REPOSITORY_URL)
    })
  })
})

/**
 * `current()` runs several times per request (storage, e-mail, audit, chat)
 * and did an upsert on each call: every configuration read became a
 * write, with `updatedAt` rewritten.
 */
describe('E2E Setting > read without write', () => {
  it('reading the configuration of an environment that already has it does not rewrite the document', async () => {
    const { workspace } = await createAuthenticatedUser()
    const settings = getInstanceByToken<SettingService>(SettingService)

    // The first read ensures the document (it may be the upsert that creates it).
    await TenantScope.runWithWorkspaceScope(workspace, () => settings.current())
    const before = await stores.settings
      .collection()
      .findOne({ workspace: workspace._id })
    expect(before).not.toBeNull()

    await new Promise((resolve) => setTimeout(resolve, 20))
    await TenantScope.runWithWorkspaceScope(workspace, () => settings.current())
    await TenantScope.runWithWorkspaceScope(workspace, () => settings.current())

    const after = await stores.settings
      .collection()
      .findOne({ workspace: workspace._id })
    expect(after?.updatedAt?.getTime()).toBe(before?.updatedAt?.getTime())
  })
})

/**
 * The settings read in the API suite (SET-01): the administrator sees the
 * secrets map as booleans and the table templates, and the visitor reads
 * nothing.
 */
describe('E2E Setting Show secrets map', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  it('secrets map with booleans only, table templates and visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()

    const shown = await supertest(kernel.server)
      .get('/setting')
      .set('Cookie', cookies)
    const anonymous = await supertest(kernel.server).get('/setting')
    const templates = shown.body.MODEL_CLONE_TABLES.map(
      (template: { _id: string }) => template._id,
    )

    expect(Object.keys(shown.body.SECRETS_CONFIGURED).sort()).toEqual([
      'EMAIL_PROVIDER_PASSWORD',
      'LLM_API_KEY',
      'MCP_SERVER_TOKEN',
      'OPENAI_API_KEY',
      'STORAGE_ACCESS_KEY',
      'STORAGE_SECRET_KEY',
    ])
    for (const value of Object.values(shown.body.SECRETS_CONFIGURED))
      expect(typeof value).toBe('boolean')
    expect(templates).toEqual(
      expect.arrayContaining([
        'KANBAN_TEMPLATE',
        'CARDS_TEMPLATE',
        'MOSAIC_TEMPLATE',
        'DOCUMENT_TEMPLATE',
        'FORUM_TEMPLATE',
        'CALENDAR_TEMPLATE',
        'DOCUMENTS_TEMPLATE',
      ]),
    )
    expect(anonymous.statusCode).toBe(401)
  })
})
