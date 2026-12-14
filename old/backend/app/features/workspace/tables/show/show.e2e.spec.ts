import {
  PERMISSION_TARGET,
  TABLE_PERMISSION,
  TablePresets,
} from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  fieldPayload,
  seedSampleTable,
  seedTable,
} from '#tests/table-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Table Show Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  describe('GET /tables/:slug', () => {
    /**
     * `table.owner` arrives hydrated, and the guard compared the id with
     * `owner.toString()` -- "[object Object]". The owner was only recognized when
     * they also appeared in `members` as OWNER; the specs did not see it because the owner
     * was always MASTER, who goes through the bypass.
     */
    it('an owner without privilege and without an entry in members opens their own table', async () => {
      const ownerValue = await createAuthenticatedUserInGroup({
        groupSlug: 'dono-comum',
        groupName: 'Dono comum',
        permissionSlugs: [],
        email: 'dono-comum@lowcodejs.test',
      })
      await seedTable({
        owner: ownerValue.user._id,
        slug: 'minha',
        fields: [fieldPayload({ name: 'Nome', slug: 'nome' })],
      })

      const response = await supertest(kernel.server)
        .get('/tables/minha')
        .set('Cookie', ownerValue.cookies)

      expect(response.statusCode).toBe(200)
    })

    it('must return the table successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const { table } = await seedSampleTable(user._id)

      const response = await supertest(kernel.server)
        .get(`/tables/${table.slug}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('My Table')
      expect(response.body.slug).toBe('my-table')
    })

    it('answers 404 TABLE_NOT_FOUND for a slug that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/nao-existe')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body).toEqual({
        message: 'Tabela não encontrada',
        status: 404,
        code: 'TABLE_NOT_FOUND',
      })
    })

    // A 404 only for visitors would tell them which slugs exist.
    it('answers a visitor 401 for a slug that does not exist', async () => {
      const response = await supertest(kernel.server).get('/tables/nao-existe')

      expect(response.statusCode).toBe(401)
      expect(response.body.code).toBe('AUTHENTICATION_REQUIRED')
    })

    // The route has optional authentication, and the table visibility is what
    // separates the visitor from the data. The old spec of this route only had
    // `expect(true).toBe(true)` (F2-17).
    it('visitor: a private table answers as non-existent, a public one opens', async () => {
      const { user: owner } = await createAuthenticatedUser()

      await seedTable({
        owner: owner._id,
        name: 'Privada',
        slug: 'privada',
      })
      await seedTable({
        owner: owner._id,
        name: 'Publica',
        slug: 'publica',
        permissions: {
          ...TablePresets.defaultPermissions(null),
          [TABLE_PERMISSION.VIEW_TABLE]: {
            kind: PERMISSION_TARGET.PUBLIC,
            group: null,
          },
        },
      })

      const missing = await supertest(kernel.server).get('/tables/nao-existe')
      const hidden = await supertest(kernel.server).get('/tables/privada')
      const open = await supertest(kernel.server).get('/tables/publica')

      expect(hidden.statusCode).toBe(401)
      expect(hidden.body.code).toBe(missing.body.code)
      expect(open.statusCode).toBe(200)
      expect(open.body.slug).toBe('publica')
    })

    it('the visitor of a public table gets neither the owner e-mail nor the scripts code', async () => {
      const { user: owner } = await createAuthenticatedUser({
        email: 'dono-publica@lowcodejs.test',
      })
      await seedTable({
        owner: owner._id,
        name: 'Publica',
        slug: 'publica',
        beforeSaveCode: '// segredo',
        permissions: {
          ...TablePresets.defaultPermissions(null),
          [TABLE_PERMISSION.VIEW_TABLE]: {
            kind: PERMISSION_TARGET.PUBLIC,
            group: null,
          },
        },
      })

      const response = await supertest(kernel.server).get('/tables/publica')

      expect(response.statusCode).toBe(200)
      expect(response.body.owner?.email).toBeUndefined()
      expect(JSON.stringify(response.body)).not.toContain(
        'dono-publica@lowcodejs.test',
      )
      expect(response.body.methods?.beforeSave?.code ?? '').toBe('')
    })

    it('a slug above 255 answers 400 INVALID_PARAMETERS; a slug of only spaces, 422', async () => {
      const { cookies } = await createAuthenticatedUser()

      const long = await supertest(kernel.server)
        .get(`/tables/${'s'.repeat(256)}`)
        .set('Cookie', cookies)
      const blank = await supertest(kernel.server)
        .get('/tables/%20%20')
        .set('Cookie', cookies)

      expect(long.statusCode).toBe(400)
      expect(long.body.code).toBe('INVALID_PARAMETERS')
      expect(blank.statusCode).toBe(422)
      expect(blank.body.code).toBe('VALIDATION_ERROR')
    })
  })

  // The trashed table opens only for whoever can manage it (restore and
  // purge live on its detail page); everyone else gets the missing-table 404.
  describe('table in the trash', () => {
    async function seedViewer(): Promise<{
      cookies: string[]
      groupId: string
    }> {
      const viewer = await createAuthenticatedUserInGroup({
        groupSlug: 'LEITOR',
        groupName: 'Leitor',
        permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE],
        email: 'leitor-show@test.com',
      })
      return { cookies: viewer.cookies, groupId: viewer.groupId }
    }

    it('opens for the owner with trashed in the body', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedSampleTable(user._id, { trashed: true })

      const response = await supertest(kernel.server)
        .get('/tables/my-table')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.trashed).toBe(true)
    })

    it('answers a viewer the same 404 as a missing table', async () => {
      const owner = await createAuthenticatedUser()
      const viewer = await seedViewer()
      await seedSampleTable(owner.user._id, {
        trashed: true,
        permissions: groupBinding(viewer.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
        ]),
      })

      const trashed = await supertest(kernel.server)
        .get('/tables/my-table')
        .set('Cookie', viewer.cookies)
      const missing = await supertest(kernel.server)
        .get('/tables/nao-existe')
        .set('Cookie', viewer.cookies)

      expect(trashed.statusCode).toBe(404)
      expect(trashed.body).toEqual(missing.body)
    })

    it('opens for the same viewer while the table is active', async () => {
      const owner = await createAuthenticatedUser()
      const viewer = await seedViewer()
      await seedSampleTable(owner.user._id, {
        permissions: groupBinding(viewer.groupId, [
          TABLE_PERMISSION.VIEW_TABLE,
        ]),
      })

      const response = await supertest(kernel.server)
        .get('/tables/my-table')
        .set('Cookie', viewer.cookies)

      expect(response.statusCode).toBe(200)
    })
  })

  /**
   * `methods.*.code` is a script executed on the server, and this route has
   * optional authentication. Fastify's serialization cuts nothing -- the
   * object comes out with `additionalProperties: true` --, so the whole code went
   * to whoever opened a public table, including a visitor without a session.
   */
  describe('script code', () => {
    const CODE = 'field.set("x", await utils.sha256("segredo"))'

    it('o dono recebe o codigo', async () => {
      const owner = await createAuthenticatedUser()

      await seedTable({
        owner: owner.user._id,
        fields: [fieldPayload({ name: 'My Field', slug: 'my-field' })],
        name: 'Com script',
        slug: 'com-script',
        beforeSaveCode: CODE,
      })

      const response = await supertest(kernel.server)
        .get('/tables/com-script')
        .set('Cookie', owner.cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.methods.beforeSave.code).toBe(CODE)
    })

    it('whoever cannot update the table does not get the code', async () => {
      const owner = await createAuthenticatedUser()

      await seedTable({
        owner: owner.user._id,
        fields: [fieldPayload({ name: 'My Field', slug: 'my-field' })],
        name: 'Com script',
        slug: 'com-script',
        beforeSaveCode: CODE,
      })

      const stranger = await createAuthenticatedUserInGroup({
        groupSlug: 'REGISTERED',
        groupName: 'Registered',
        permissionSlugs: ['VIEW_TABLE'],
        email: 'estranho-show@test.com',
      })

      const response = await supertest(kernel.server)
        .get('/tables/com-script')
        .set('Cookie', stranger.cookies)

      // The whole body, and not only the field: the code cannot reappear through
      // any other key of the response.
      expect(JSON.stringify(response.body)).not.toContain('sha256')
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('a table of one environment answers 404 when read by the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const created = await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Contratos Alpha' })

    const fromBeta = await supertest(kernel.server)
      .get(`/tables/${created.body.slug}`)
      .set('Cookie', beta.member.cookies)
      .set('x-workspace', beta.workspace.slug)

    expect(fromBeta.statusCode).toBe(404)
  })
})
