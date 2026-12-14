import { AREA_CAPABILITY } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import SettingService from '#services/setting/setting.service'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Setting Update Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  describe('PUT /setting', () => {
    it('must update the settings successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          SYSTEM_NAME: 'Test System',
          LOCALE: 'pt-br',
          FILE_UPLOAD_MAX_SIZE: 5242880,
          FILE_UPLOAD_ACCEPTED: 'image/png;image/jpeg;application/pdf',
          FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 10,
          PAGINATION_PER_PAGE: 50,
          LOGO_SMALL_URL: null,
          LOGO_LARGE_URL: null,
          EMAIL_PROVIDER_PASSWORD: 'test-password',
          EMAIL_PROVIDER_HOST: 'smtp.test.com',
          EMAIL_PROVIDER_PORT: 587,
          EMAIL_PROVIDER_USER: 'test@test.com',
        })

      expect(response.statusCode).toBe(200)
      expect(response.body.LOCALE).toBe('pt-br')
      expect(response.body.PAGINATION_PER_PAGE).toBe(50)
    })

    it('MODEL_CLONE_TABLES comes out with the whole template table, fields included', async () => {
      // Mongoose's populate cascaded Table's pre(/^find/): the table
      // came with `fields`, `logo` and `owner` populated. The store only loaded
      // the raw table document, and `fields` came back as a list of ids.
      const { cookies, user } = await createAuthenticatedUser()
      const { table, fields } = await seedTable({
        owner: user._id,
        slug: 'modelo',
        fields: [fieldPayload({ name: 'Titulo', slug: 'titulo' })],
      })

      const response = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({ MODEL_CLONE_TABLES: [table._id] })
      expect(response.statusCode).toBe(200)

      const setting =
        await getInstanceByToken<SettingService>(SettingService).instance()
      const [model] = setting?.MODEL_CLONE_TABLES ?? []
      expect(model).toMatchObject({
        _id: table._id,
        slug: 'modelo',
        fields: [{ _id: itemAt(fields, 0)._id, slug: 'titulo' }],
        owner: { _id: user._id },
      })
    })

    // The PUT body feeds the same form as the GET. Returning the credential
    // here would reopen through saving the hole the GET closed.
    it('does not return the credential it has just stored', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          EMAIL_PROVIDER_HOST: 'smtp.test.com',
          EMAIL_PROVIDER_PORT: 587,
          EMAIL_PROVIDER_USER: 'test@test.com',
          EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
          MCP_SERVER_TOKEN: 'token-do-mcp',
          LLM_API_KEY: 'chave-do-llm',
        })

      expect(response.statusCode).toBe(200)
      expect(response.body).not.toHaveProperty('EMAIL_PROVIDER_PASSWORD')
      expect(response.body).not.toHaveProperty('MCP_SERVER_TOKEN')
      expect(response.body).not.toHaveProperty('LLM_API_KEY')
      expect(response.body).not.toHaveProperty('OPENAI_API_KEY')

      expect(response.body.SECRETS_CONFIGURED.EMAIL_PROVIDER_PASSWORD).toBe(
        true,
      )
      expect(response.body.SECRETS_CONFIGURED.MCP_SERVER_TOKEN).toBe(true)
      expect(response.body.SECRETS_CONFIGURED.LLM_API_KEY).toBe(true)
      expect(response.body.SECRETS_CONFIGURED.STORAGE_ACCESS_KEY).toBe(false)
    })

    // The form no longer receives the stored value, so on save it can only
    // send what the user typed. If missing or empty deleted the
    // credential, each "Salvar" on the Settings screen would bring down S3, the
    // SMTP and the installation assistant.
    it('preserves the credential when the patch omits it or sends it empty', async () => {
      const { cookies } = await createAuthenticatedUser()

      await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          STORAGE_ACCESS_KEY: 'chave-do-s3',
          STORAGE_SECRET_KEY: 'segredo-do-s3',
          EMAIL_PROVIDER_HOST: 'smtp.test.com',
          EMAIL_PROVIDER_PORT: 587,
          EMAIL_PROVIDER_USER: 'test@test.com',
          EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
          MCP_SERVER_TOKEN: 'token-do-mcp',
          LLM_API_KEY: 'chave-do-llm',
        })

      const omitted = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({ SYSTEM_NAME: 'Sem os segredos' })

      expect(omitted.statusCode).toBe(200)
      expect(omitted.body.SECRETS_CONFIGURED).toEqual({
        STORAGE_ACCESS_KEY: true,
        STORAGE_SECRET_KEY: true,
        EMAIL_PROVIDER_PASSWORD: true,
        MCP_SERVER_TOKEN: true,
        LLM_API_KEY: true,
        OPENAI_API_KEY: true,
      })

      // The write-only field comes back empty from the form when the user does not
      // type it. Empty means "I did not touch it", never "delete".
      const blank = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          STORAGE_ACCESS_KEY: '',
          STORAGE_SECRET_KEY: '',
          EMAIL_PROVIDER_PASSWORD: '',
          MCP_SERVER_TOKEN: null,
          LLM_API_KEY: null,
        })

      expect(blank.statusCode).toBe(200)
      expect(blank.body.SECRETS_CONFIGURED.STORAGE_ACCESS_KEY).toBe(true)
      expect(blank.body.SECRETS_CONFIGURED.STORAGE_SECRET_KEY).toBe(true)
      expect(blank.body.SECRETS_CONFIGURED.EMAIL_PROVIDER_PASSWORD).toBe(true)
      expect(blank.body.SECRETS_CONFIGURED.MCP_SERVER_TOKEN).toBe(true)
      expect(blank.body.SECRETS_CONFIGURED.LLM_API_KEY).toBe(true)

      // `includeHidden` is the old `select('+field')`: without it the collection's
      // default projection hides the two secrets.
      const stored = await stores.settings
        .collection()
        .findOne({}, { includeHidden: true })

      // At rest the secret is ciphertext: a Mongo dump, backup and replica do not
      // deliver the S3 credential nor the SMTP password.
      expect(stored?.STORAGE_SECRET_KEY).toMatch(/^enc:v2:/)
      expect(stored?.EMAIL_PROVIDER_PASSWORD).toMatch(/^enc:v2:/)
      expect(JSON.stringify(stored)).not.toContain('segredo-do-s3')
      expect(JSON.stringify(stored)).not.toContain('senha-do-smtp')

      // And the consumer receives it in clear text. This is the only read path:
      // storage-config, e-mail, chat/LLM and MCP read the Setting through here.
      const setting = getInstanceByToken<SettingService>(SettingService)
      const emClaro = await setting.instance()
      expect(emClaro?.STORAGE_SECRET_KEY).toBe('segredo-do-s3')
      expect(emClaro?.EMAIL_PROVIDER_PASSWORD).toBe('senha-do-smtp')
      expect(emClaro?.MCP_SERVER_TOKEN).toBe('token-do-mcp')
      expect(emClaro?.LLM_API_KEY).toBe('chave-do-llm')
      expect(emClaro?.STORAGE_ACCESS_KEY).toBe('chave-do-s3')
    })

    /**
     * Changing the storage belongs to the file migration, which is MASTER-only. With
     * MANAGE_SETTINGS one could point the driver at a bucket of one's own.
     */
    it('only MASTER changes the storage; the rest of the form stays free', async () => {
      await createAuthenticatedUser()
      const gestor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_CONFIG',
        groupName: 'Gestor de configuracoes',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_SETTINGS],
      })

      const storage = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', gestor.cookies)
        .send({
          STORAGE_DRIVER: 's3',
          STORAGE_ENDPOINT: 'https://bucket-do-gestor.example',
          STORAGE_BUCKET: 'meu',
          STORAGE_ACCESS_KEY: 'a',
          STORAGE_SECRET_KEY: 'b',
        })
      expect(storage.statusCode).toBe(403)
      expect(storage.body.code).toBe('STORAGE_SETTINGS_MASTER_ONLY')

      // The form sends the current driver and the secrets blank on every
      // save: that is not changing the storage.
      const current = await supertest(kernel.server)
        .get('/setting')
        .set('Cookie', gestor.cookies)
      const form = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', gestor.cookies)
        .send({
          SYSTEM_NAME: 'Nome novo',
          STORAGE_DRIVER: current.body.STORAGE_DRIVER,
          STORAGE_SECRET_KEY: '',
        })
      expect(form.statusCode).toBe(200)
    })

    // The trusted MCP server sends each chat user's session token
    // to this API base; a workspace admin pointed it at its own host.
    it('only MASTER changes the API URL the MCP server calls', async () => {
      const master = await createAuthenticatedUser()
      const gestor = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_CONFIG',
        groupName: 'Gestor de configuracoes',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_SETTINGS],
      })

      const denied = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', gestor.cookies)
        .send({ MCP_LOWCODE_API_URL: 'https://atacante.example' })
      expect(denied.statusCode).toBe(403)
      expect(denied.body.code).toBe('MCP_API_URL_MASTER_ONLY')

      const allowed = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', master.cookies)
        .send({ MCP_LOWCODE_API_URL: 'http://api:3000' })
      expect(allowed.statusCode).toBe(200)

      // Echoing the stored value with the rest of the form is not a change.
      const form = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', gestor.cookies)
        .send({
          SYSTEM_NAME: 'Nome novo',
          MCP_LOWCODE_API_URL: 'http://api:3000',
        })
      expect(form.statusCode).toBe(200)
    })

    /**
     * The secret is write-only: changing only the address sent the stored secret
     * to the new server, of whoever changed it.
     */
    it('changing the address requires providing the secret again', async () => {
      const { cookies } = await createAuthenticatedUser()
      await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          EMAIL_PROVIDER_HOST: 'smtp.legitimo.com',
          EMAIL_PROVIDER_PORT: 587,
          EMAIL_PROVIDER_USER: 'u@legitimo.com',
          EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
        })

      const moved = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({ EMAIL_PROVIDER_HOST: 'smtp.do-atacante.com' })
      expect(moved.statusCode).toBe(422)
      expect(moved.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')

      const resent = await supertest(kernel.server)
        .put('/setting')
        .set('Cookie', cookies)
        .send({
          EMAIL_PROVIDER_HOST: 'smtp.novo.com',
          EMAIL_PROVIDER_PASSWORD: 'senha-nova',
        })
      expect(resent.statusCode).toBe(200)
    })
  })
})

describe('E2E Setting Update refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  it('answers 403 to whom lacks MANAGE_SETTINGS and writes nothing', async () => {
    await createAuthenticatedUser()
    const outsider = await createOutsider()

    const response = await supertest(kernel.server)
      .put('/setting')
      .set('Cookie', outsider.cookies)
      .send({ SYSTEM_NAME: 'Sequestrado' })

    expect(response.statusCode).toBe(403)
    expect(
      await stores.settings
        .collection()
        .countDocuments({ SYSTEM_NAME: 'Sequestrado' }),
    ).toBe(0)
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send({ SYSTEM_NAME: 'Invalido', PAGINATION_PER_PAGE: 'muitos' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('PAGINATION_PER_PAGE')
    expect(
      await stores.settings
        .collection()
        .countDocuments({ SYSTEM_NAME: 'Invalido' }),
    ).toBe(0)
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .put('/setting')
      .send({ SYSTEM_NAME: 'Anonimo' })

    expect(response.statusCode).toBe(401)
  })
})

describe('E2E Setting Update data driver', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  it('ignores DATA_DRIVER in the body: the data driver is fixed after the setup', async () => {
    const { cookies } = await createAuthenticatedUser()
    const before = await supertest(kernel.server)
      .get('/setting')
      .set('Cookie', cookies)
    expect(before.statusCode).toBe(200)
    let other = 'mongo'
    if (before.body.DATA_DRIVER === 'mongo') other = 'postgres'

    const response = await supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send({ DATA_DRIVER: other, SYSTEM_NAME: 'Driver fixo' })

    expect(response.statusCode).toBe(200)
    const after = await supertest(kernel.server)
      .get('/setting')
      .set('Cookie', cookies)
    expect(after.body.SYSTEM_NAME).toBe('Driver fixo')
    expect(after.body.DATA_DRIVER).toBe(before.body.DATA_DRIVER)
  })
})

/**
 * The settings update in the API suite (SET-02): values outside
 * the rule are refused, `null` on a field that does not accept null is discarded, an
 * S3 without the keys is refused, the assistant and migration keys are not
 * stored by the PUT, and changing the address of any provider requires the secret
 * again.
 */
describe('E2E Setting Update rules', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  function put(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send(body)
  }

  it('refuses a value outside the rule of each key', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cases: Array<[string, object]> = [
      ['LOCALE fr-fr', { LOCALE: 'fr-fr' }],
      ['AI_LLM_PROVIDER xyz', { AI_LLM_PROVIDER: 'xyz' }],
      ['REPOSITORY_URL invalida', { REPOSITORY_URL: 'nao-url' }],
      ['FILE_UPLOAD_MAX_SIZE 0', { FILE_UPLOAD_MAX_SIZE: 0 }],
      ['PAGINATION_PER_PAGE 0', { PAGINATION_PER_PAGE: 0 }],
      ['STORAGE_DRIVER ftp', { STORAGE_DRIVER: 'ftp' }],
      ['MCP_SERVER_URL nao-url', { MCP_SERVER_URL: 'nao-url' }],
      ['AUDIT_LOG_ACTIONS invalida', { AUDIT_LOG_ACTIONS: ['X'] }],
      ['SYSTEM_NAME acima de 100', { SYSTEM_NAME: 'x'.repeat(101) }],
      ['SMTP sem porta, usuario e senha', { EMAIL_PROVIDER_HOST: 'smtp.x' }],
      ['S3 sem as chaves', { STORAGE_DRIVER: 's3' }],
    ]

    for (const [label, body] of cases) {
      const response = await put(cookies, body)
      expect(response.statusCode, label).toBe(422)
      expect(response.body.code, label).toBe('VALIDATION_ERROR')
    }
  })

  it('discards null in REPOSITORY_URL and the assistant and migration keys', async () => {
    const { cookies } = await createAuthenticatedUser()
    const before = await supertest(kernel.server)
      .get('/setting')
      .set('Cookie', cookies)

    const nullUrl = await put(cookies, { REPOSITORY_URL: null })
    let step = 'admin'
    if (before.body.SETUP_CURRENT_STEP === 'admin') step = 'storage'
    const internal = await put(cookies, {
      SYSTEM_DESCRIPTION: 'Auditoria',
      SETUP_CURRENT_STEP: step,
      MIGRATION_X: 1,
    })
    const stored = await stores.settings
      .collection()
      .findOne({ SYSTEM_DESCRIPTION: 'Auditoria' })

    expect(nullUrl.statusCode).toBe(200)
    expect(nullUrl.body.REPOSITORY_URL).toBe(before.body.REPOSITORY_URL)
    expect(internal.statusCode).toBe(200)
    expect(internal.body).not.toHaveProperty('MIGRATION_X')
    expect(stored?.SETUP_CURRENT_STEP ?? null).not.toBe(step)
  })

  it('changing the LLM, MCP and S3 address requires the secret again', async () => {
    const { cookies } = await createAuthenticatedUser()
    const configured: Array<[object, object]> = [
      [
        { LLM_BASE_URL: 'https://llm.exemplo/v1', OPENAI_API_KEY: 'sk-1' },
        { LLM_BASE_URL: 'https://outro.exemplo/v1' },
      ],
      [
        { MCP_SERVER_URL: 'https://mcp.exemplo', MCP_SERVER_TOKEN: 'tok-1' },
        { MCP_SERVER_URL: 'https://mcp2.exemplo' },
      ],
      [
        {
          STORAGE_ENDPOINT: 'https://s3.exemplo',
          STORAGE_SECRET_KEY: 's3-1',
        },
        { STORAGE_ENDPOINT: 'https://s3b.exemplo' },
      ],
    ]

    for (const [first, moved] of configured) {
      await put(cookies, first).expect(200)
      const response = await put(cookies, moved)
      expect(response.statusCode, JSON.stringify(moved)).toBe(422)
      expect(response.body.code).toBe('SECRET_REQUIRED_ON_ENDPOINT_CHANGE')
    }
    const shown = await supertest(kernel.server)
      .get('/setting')
      .set('Cookie', cookies)
    expect(shown.body.SECRETS_CONFIGURED).toMatchObject({
      OPENAI_API_KEY: true,
      MCP_SERVER_TOKEN: true,
      STORAGE_SECRET_KEY: true,
    })
    for (const secret of ['sk-1', 'tok-1', 's3-1'])
      expect(shown.text).not.toContain(secret)
  })
})

describe('E2E Setting Update theme', () => {
  beforeEach(async () => {
    await resetSuite(stores.settings)
  })

  function put(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .put('/setting')
      .set('Cookie', cookies)
      .send(body)
  }

  it('lets the MASTER switch the template and adjust it, and shows it back', async () => {
    const { cookies } = await createAuthenticatedUser()

    const switched = await put(cookies, {
      TEMPLATE: 'corporate',
      TEMPLATE_PRIMARY_COLOR: '#112233',
    })

    expect(switched.statusCode).toBe(200)
    expect(switched.body).toMatchObject({
      TEMPLATE: 'corporate',
      TEMPLATE_PRIMARY_COLOR: '#112233',
    })

    const pub = await supertest(kernel.server).get('/setting/public')
    expect(pub.body).toMatchObject({
      TEMPLATE: 'corporate',
      TEMPLATE_PRIMARY_COLOR: '#112233',
    })
  })

  it('answers 422 TEMPLATE_UNKNOWN for a template that is not on disk', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await put(cookies, { TEMPLATE: 'nao-existe' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('TEMPLATE_UNKNOWN')
  })

  it('answers 422 for a color that is not a 6-digit hex', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await put(cookies, {
      TEMPLATE: 'default',
      TEMPLATE_PRIMARY_COLOR: 'red',
    })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('TEMPLATE_ADJUSTMENT_INVALID')
  })

  it('answers 403 to MANAGE_SETTINGS without MASTER trying to change the theme', async () => {
    await createAuthenticatedUser()
    const { cookies } = await createAuthenticatedUserInGroup({
      groupSlug: 'GESTOR_TEMA',
      groupName: 'Gestor de tema',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_SETTINGS],
    })

    const response = await put(cookies, { TEMPLATE: 'corporate' })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('TEMPLATE_SETTINGS_MASTER_ONLY')
  })
})
