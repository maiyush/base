import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import { cleanDatabase, createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores, orFail } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Import', () => {
  beforeEach(() => cleanDatabase())

  it('an invalid package is refused before provisioning: the slug stays free', async () => {
    // The environment was provisioned and only then the package failed: what was left was an
    // empty environment with the identifier burned (archived or existing,
    // it cannot be reused).
    const master = await createAuthenticatedUser()

    const refused = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({
        name: 'Importado',
        slug: 'importado',
        package: { header: { platform: 'outra' }, tables: [] },
      })
    expect(refused.statusCode).toBe(400)
    expect(refused.body.code).toBe('INVALID_PLATFORM')

    const burned = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      stores.workspaces.collection().findOne({ slug: 'importado' }),
    )
    expect(burned).toBeNull()

    const created = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({ name: 'Importado', slug: 'importado' })
    expect(created.statusCode).toBe(201)
  })

  it('an environment identifier in the trash answers 409 WORKSPACE_SLUG_TRASHED', async () => {
    const master = await createAuthenticatedUser()
    const created = await supertest(kernel.server)
      .post('/workspaces')
      .set('Cookie', master.cookies)
      .send({ name: 'Arquivado', slug: 'imp-arquivado' })
    await supertest(kernel.server)
      .patch(`/workspaces/${created.body._id}/archive`)
      .set('Cookie', master.cookies)
      .expect(204)

    const response = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({ name: 'X', slug: 'imp-arquivado', package: null })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('WORKSPACE_SLUG_TRASHED')
  })

  it.each([
    ['pacote em texto', { slug: 'imp-texto', package: 'texto' }],
    ['identificador fora do padrao', { slug: 'Com Espaco' }],
  ])('answers 422 VALIDATION_ERROR for %s', async (_label, body) => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({ name: 'X', ...body })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server)
      .post('/workspaces/import')
      .send({ name: 'X', slug: 'imp-anonimo', package: null })

    expect(response.statusCode).toBe(401)
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the environment admin does not import, that is instance authority', async () => {
    const { alpha } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Gama', slug: 'gama', package: null })

    expect(response.statusCode).toBe(403)
  })

  it('importing creates a separate environment, without touching the source', async () => {
    const { alpha } = await makeIsolationPair()
    // Installation MASTER: it is who can import.
    const master = await createAuthenticatedUser()

    const exported = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/export`)
      .set('Cookie', master.cookies)

    expect(exported.statusCode).toBe(200)

    const imported = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({
        name: 'Alpha Cópia',
        slug: 'alpha-copia',
        package: exported.body.package,
      })

    expect(imported.statusCode).toBe(201)
    expect(imported.body._id).not.toBe(alpha.workspace._id)
    expect(imported.body.slug).toBe('alpha-copia')

    // The source stays up: importing is copying, never moving.
    const origin = await orFail(
      stores.workspaces.collection().findOne({
        _id: alpha.workspace._id,
      }),
    )
    expect(origin.trashed).toBe(false)
  })

  it('importing with an already taken identifier answers 409', async () => {
    const { alpha } = await makeIsolationPair()
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .post('/workspaces/import')
      .set('Cookie', master.cookies)
      .send({
        name: 'Colisão',
        slug: alpha.workspace.slug,
        package: null,
      })

    expect(response.statusCode).toBe(409)
    expect(response.body.code).toBe('WORKSPACE_ALREADY_EXISTS')
  })
})
