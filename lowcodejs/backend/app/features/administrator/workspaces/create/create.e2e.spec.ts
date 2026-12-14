import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { cleanDatabase, createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Create Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('POST /workspaces', () => {
    it('MASTER creates the environment with its own database and storage prefix', async () => {
      const master = await createAuthenticatedUser()

      const first = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Gama', slug: 'gama' })
      const second = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Delta', slug: 'delta' })

      expect(first.statusCode).toBe(201)
      expect(second.statusCode).toBe(201)
      expect(first.body.slug).toBe('gama')
      const stored = await stores.workspaces
        .collection()
        .find({ slug: { $in: ['gama', 'delta'] } })
        .toArray()
      const databases = new Set(stored.map((item) => item.dataDatabase))
      expect(databases.size).toBe(2)
    })

    it('quando duas requisicoes simultaneas criam o mesmo identificador, so uma cria e as outras recebem 409', async () => {
      const master = await createAuthenticatedUser()
      const send = (): Promise<supertest.Response> =>
        supertest(kernel.server)
          .post('/workspaces')
          .set('Cookie', master.cookies)
          .send({ name: 'Corrida', slug: 'corrida' })

      const responses = await Promise.all(Array.from({ length: 6 }, send))

      expect(responses.map((r) => r.statusCode).sort()).toEqual([
        201, 409, 409, 409, 409, 409,
      ])
      expect(
        await stores.workspaces
          .collection()
          .countDocuments({ slug: 'corrida' }),
      ).toBe(1)
    })

    it('409 WORKSPACE_ALREADY_EXISTS for a taken identifier', async () => {
      const master = await createAuthenticatedUser()
      await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Gama', slug: 'gama' })

      const response = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Outro Gama', slug: 'gama' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('WORKSPACE_ALREADY_EXISTS')
    })

    it('404 WORKSPACE_CLONE_SOURCE_NOT_FOUND for a non-existent clone source', async () => {
      const master = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({
          name: 'Gama',
          slug: 'gama',
          cloneFrom: '507f1f77bcf86cd799439011',
        })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('WORKSPACE_CLONE_SOURCE_NOT_FOUND')
    })

    it('422 for an identifier outside the pattern', async () => {
      const master = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Gama', slug: 'Gama Maiusculo' })

      expect(response.statusCode).toBe(422)
    })

    it.each([
      ['identificador com espaco', { slug: 'com espaco' }],
      ['identificador de uma letra', { slug: 'a' }],
      ['identificador com sublinhado', { slug: 'com_underscore' }],
      ['identificador acima de 80', { slug: 'x'.repeat(81) }],
      ['nome acima de 120', { name: 'n'.repeat(121) }],
      ['descricao acima de 500', { description: 'd'.repeat(501) }],
      ['origem de clone que nao e id', { cloneFrom: 'xyz' }],
    ])('422 VALIDATION_ERROR for %s, nothing created', async (_label, body) => {
      const master = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Invalido', slug: 'invalido', ...body })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
      expect(
        await stores.workspaces.collection().countDocuments({
          name: { $in: ['Invalido', 'n'.repeat(121)] },
        }),
      ).toBe(0)
    })

    it('an environment identifier in the trash answers 409 WORKSPACE_SLUG_TRASHED', async () => {
      const master = await createAuthenticatedUser()
      const created = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'Arquivado', slug: 'arquivado' })
      await supertest(kernel.server)
        .patch(`/workspaces/${created.body._id}/archive`)
        .set('Cookie', master.cookies)
        .expect(204)

      const response = await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({ name: 'De novo', slug: 'arquivado' })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('WORKSPACE_SLUG_TRASHED')
      expect(response.body.errors).toHaveProperty('slug')
    })

    it('a non-existent clone source does not spend the identifier', async () => {
      const master = await createAuthenticatedUser()
      await supertest(kernel.server)
        .post('/workspaces')
        .set('Cookie', master.cookies)
        .send({
          name: 'Sem origem',
          slug: 'sem-origem',
          cloneFrom: '507f1f77bcf86cd799439011',
        })
        .expect(404)

      expect(
        await stores.workspaces.collection().countDocuments({
          slug: 'sem-origem',
        }),
      ).toBe(0)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/workspaces')
        .send({ name: 'Gama', slug: 'gama' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the environment admin does not create a new environment, that is instance authority', async () => {
    const { alpha } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .post('/workspaces')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Gama', slug: 'gama' })

    expect(response.statusCode).toBe(403)
  })
})
