import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
  createTableViaApi,
} from '#tests/auth-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace Export Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('GET /workspaces/:_id/export', () => {
    it('403 without MANAGE_WORKSPACE', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'exportar-sem',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get(`/workspaces/${alpha.workspace._id}/export`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/workspaces/507f1f77bcf86cd799439011/export',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the admin of one environment does not export the other', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get(`/workspaces/${beta.workspace._id}/export`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    // Not a member of beta: the same 404 as a missing workspace (backend.md §4.6).
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it('exporting the own environment returns the envelope with its identity', async () => {
    const { alpha } = await makeIsolationPair()

    await supertest(kernel.server)
      .post('/tables')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ name: 'Clientes Alpha' })

    const response = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/export`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.workspace.slug).toBe(alpha.workspace.slug)
    expect(response.body.package).not.toBeNull()
  })

  it('rows=false exports the structure and rows=true takes the rows', async () => {
    const { alpha } = await makeIsolationPair()
    const table = await createTableViaApi(alpha, 'Exportada')
    await supertest(kernel.server)
      .post(`/tables/${table.slug}/rows`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
      .send({ nome: 'linha exportada' })
      .expect(201)

    const structure = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/export`)
      .query({ rows: false })
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)
    const full = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/export`)
      .query({ rows: true })
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(structure.statusCode).toBe(200)
    expect(structure.body).toMatchObject({
      workspace: { slug: alpha.workspace.slug },
      exportType: 'structure',
    })
    expect(structure.body.exportedAt).toBeTruthy()
    expect(structure.headers['content-disposition']).toBe(
      `attachment; filename="workspace-${alpha.workspace.slug}.json"`,
    )
    expect(structure.body.package.header.platform).toBe('lowcodejs')
    expect(structure.body.package.tables[0].data).toBeFalsy()
    expect(full.statusCode).toBe(200)
    expect(full.body.exportType).toBe('full')
    expect(full.body.package.tables[0].data.rows[0].nome).toBe(
      'linha exportada',
    )
  })

  it('an environment without tables exports a null package', async () => {
    const { alpha } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get(`/workspaces/${alpha.workspace._id}/export`)
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    expect(response.body.package).toBeNull()
  })
})

describe('E2E Workspace Export refusals', () => {
  beforeEach(() => cleanDatabase())

  it('answers 404 WORKSPACE_NOT_FOUND for an id that does not exist', async () => {
    const master = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .get('/workspaces/507f1f77bcf86cd799439011/export')
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('WORKSPACE_NOT_FOUND')
  })

  it.each([
    ['rows que nao e booleano', 'WORKSPACE', { rows: 'talvez' }],
    ['id malformado', 'nao-e-id', {}],
  ])('answers 422 VALIDATION_ERROR for %s', async (_label, id, query) => {
    const master = await createAuthenticatedUser()
    const path = id.replace('WORKSPACE', master.workspace._id)

    const response = await supertest(kernel.server)
      .get(`/workspaces/${path}/export`)
      .query(query)
      .set('Cookie', master.cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS when a table of the workspace is closed to the manager', async () => {
    const master = await createAuthenticatedUser()
    await createTableViaApi(
      { workspace: master.workspace, member: master },
      'Privada',
    )
    const manager = await createAuthenticatedUserInGroup({
      groupSlug: 'GESTOR_DO_AMBIENTE',
      groupName: 'Gestor do ambiente',
      permissionSlugs: [AREA_CAPABILITY.MANAGE_WORKSPACE],
    })

    const response = await supertest(kernel.server)
      .get(`/workspaces/${master.workspace._id}/export`)
      .set('Cookie', manager.cookies)
      .set('x-workspace', master.workspace.slug)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
  })
})
