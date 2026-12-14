import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Update Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('PUT /workspaces/:_id', () => {
    it('an admin renames their own environment, and the identifier stays', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'renomear',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
      })

      const response = await supertest(kernel.server)
        .put(`/workspaces/${alpha.workspace._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ name: 'Nome novo' })

      expect(response.statusCode).toBe(200)
      expect(response.body.name).toBe('Nome novo')
      expect(response.body.slug).toBe('renomear')
    })

    it('403 without MANAGE_WORKSPACE', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'sem-capacidade',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .put(`/workspaces/${alpha.workspace._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ name: 'Nome novo' })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .put('/workspaces/507f1f77bcf86cd799439011')
        .send({ name: 'x' })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the admin of one environment does not rename the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .put(`/workspaces/${beta.workspace._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Sequestrado' })

    // Not a member of beta: the same 404 as a missing workspace (backend.md §4.6).
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })
})

describe('E2E Workspace Update refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 404 WORKSPACE_NOT_FOUND for an id that does not exist', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put('/workspaces/507f1f77bcf86cd799439011')
      .set('Cookie', master.cookies)
      .set('x-workspace', master.workspace.slug)
      .send({ name: 'Nome novo' })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('answers 422 VALIDATION_ERROR naming the field and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'nome-invalido',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const response = await supertest(kernel.server)
      .put(`/workspaces/${alpha.workspace._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: '' })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('name')
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: alpha.workspace._id })
    expect(stored?.name).toBe('nome-invalido')
  })

  it('discards slug and isDefault from the body: the identifier and the default mark stay', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'extras',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const response = await supertest(kernel.server)
      .put(`/workspaces/${alpha.workspace._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Extras', slug: 'outro-slug', isDefault: true })

    expect(response.statusCode).toBe(200)
    expect(response.body.slug).toBe('extras')
    expect(response.body.isDefault).toBe(false)
  })

  it('answers 422 VALIDATION_ERROR for a name above 120 characters', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .put(`/workspaces/${master.workspace._id}`)
      .set('Cookie', master.cookies)
      .send({ name: 'n'.repeat(121) })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('malformed id: 422 in the installation plane, 403 WORKSPACE_TARGET_MISMATCH inside an environment', async () => {
    const master = await createAuthenticatedUser()
    const alpha = await createIsolatedWorkspace({
      slug: 'alvo-malformado',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const installation = await supertest(kernel.server)
      .put('/workspaces/nao-e-id')
      .set('Cookie', master.cookies)
      .send({ name: 'x' })
    const inside = await supertest(kernel.server)
      .put('/workspaces/nao-e-id')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'x' })

    expect(installation.statusCode).toBe(422)
    expect(installation.body.code).toBe('VALIDATION_ERROR')
    expect(inside.statusCode).toBe(403)
    expect(inside.body.code).toBe('WORKSPACE_TARGET_MISMATCH')
  })

  it('answers 403 without MANAGE_WORKSPACE and writes nothing', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'sem-capacidade-nome',
      permissionSlugs: [],
    })

    const response = await supertest(kernel.server)
      .put(`/workspaces/${alpha.workspace._id}`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Sequestrado' })

    expect(response.statusCode).toBe(403)
    const stored = await stores.workspaces
      .collection()
      .findOne({ _id: alpha.workspace._id })
    expect(stored?.name).toBe('sem-capacidade-nome')
  })
})
