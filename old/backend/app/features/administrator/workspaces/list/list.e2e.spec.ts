import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { cleanDatabase, createIsolatedWorkspace } from '#tests/auth-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E Workspace List Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('GET /workspaces', () => {
    it('a member sees their own environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lista-alpha',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get('/workspaces')
        .set('Cookie', alpha.member.cookies)

      expect(response.statusCode).toBe(200)
      expect(JSON.stringify(response.body)).toContain('lista-alpha')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get('/workspaces')

      expect(response.statusCode).toBe(401)
    })

    it('non-boolean trashed answers 422 VALIDATION_ERROR', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lista-trashed',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get('/workspaces')
        .query({ trashed: 'talvez' })
        .set('Cookie', alpha.member.cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('for whoever is not MASTER, trashed=true returns the same list', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lista-ignora',
        permissionSlugs: [],
      })
      const list = (query: Record<string, boolean>): supertest.Test =>
        supertest(kernel.server)
          .get('/workspaces')
          .query(query)
          .set('Cookie', alpha.member.cookies)

      const plain = await list({})
      const trashed = await list({ trashed: true })

      expect(trashed.statusCode).toBe(200)
      expect(trashed.body.data).toEqual(plain.body.data)
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  it('the environments listing returns only those the user is a member of', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get('/workspaces')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    const ids = response.body.data.map((item: { _id: string }) => item._id)
    expect(ids).toContain(alpha.workspace._id)
    expect(ids).not.toContain(beta.workspace._id)
  })
})
