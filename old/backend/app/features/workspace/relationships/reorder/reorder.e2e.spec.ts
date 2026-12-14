import { RELATIONSHIP_ON_DELETE, TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createIsolatedWorkspace,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  bindTagViewer,
  listedTagLinkIds,
  PIVOT_CAPABILITIES,
  provisionCoursesStudents,
  seedPivotRelationship,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'
import { seedEndpointTable } from '#tests/table-seed-fixtures'

describe('E2E Relationship Reorder Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({
      dynamic: true,
      relationships: true,
      workspaces: true,
    })
  })

  describe('PATCH /tables/:slug/relationships/:id/links/reorder', () => {
    it('stores the order of the links of the relationship itself', async () => {
      const {
        cookies,
        relationshipId,
        clienteId: customerId,
      } = await seedTaggedClient()
      const listed = await supertest(kernel.server)
        .get(`/tables/clientes/relationships/${relationshipId}/links`)
        .query({ side: 'source', recordId: customerId, page: 1, perPage: 10 })
        .set('Cookie', cookies)
      expect(listed.statusCode).toBe(200)
      const linkIds: Array<string> = listed.body.data.map(
        (link: { _id: string }) => String(link._id),
      )

      const response = await supertest(kernel.server)
        .patch(`/tables/clientes/relationships/${relationshipId}/links/reorder`)
        .set('Cookie', cookies)
        .send({
          items: linkIds.map((linkId, index) => ({
            linkId,
            order: linkIds.length - index,
          })),
        })

      expect(response.statusCode).toBe(204)
      for (const [index, linkId] of linkIds.entries()) {
        const stored = await orFail(
          stores.relationshipLinks.findById(relationshipId, linkId),
        )
        expect(stored.order).toBe(linkIds.length - index)
      }
    })

    /**
     * The `linkId` comes from the body and was not checked against the route's
     * relationship: with access to **one** relationship one could reorder the link
     * of any other of the environment.
     */
    it('does not reorder the link of another relationship', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'link-alpha-reorder',
        permissionSlugs: PIVOT_CAPABILITIES,
      })

      const meu = await seedPivotRelationship(alpha, 'Meu')
      const alheio = await seedPivotRelationship(alpha, 'Alheio')

      const response = await supertest(kernel.server)
        .patch(
          `/tables/${meu.tableSlug}/relationships/${meu.relationshipId}/links/reorder`,
        )
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
        .send({ items: [{ linkId: alheio.linkId, order: 99 }] })

      expect(response.statusCode).toBe(204)

      const untouched = await TenantScope.runWithWorkspaceScope(
        alpha.workspace,
        () =>
          orFail(
            stores.relationshipLinks.findById(
              alheio.relationshipId,
              alheio.linkId,
            ),
          ),
      )
      expect(untouched.order).toBe(0)
    })

    it('422 RELATIONSHIP_ORDER_UNSUPPORTED for a relationship without a pivot', async () => {
      // Only the pivot (N:N) has a persistable order: 1:N keeps the link in the FK.
      const { cookies, user } = await createAuthenticatedUser()
      const pais = await seedEndpointTable({
        name: 'Pais',
        slug: 'pais',
        ownerId: user._id,
        multiple: true,
      })
      const filhos = await seedEndpointTable({
        name: 'Filhos',
        slug: 'filhos',
        ownerId: user._id,
        multiple: false,
      })
      const created = await supertest(kernel.server)
        .post('/tables/pais/relationships')
        .set('Cookie', cookies)
        .send({
          name: 'Pais e filhos',
          source: pais,
          target: filhos,
          onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
        })
      expect(created.statusCode).toBe(201)

      const response = await supertest(kernel.server)
        .patch(`/tables/pais/relationships/${created.body._id}/links/reorder`)
        .set('Cookie', cookies)
        .send({ items: [{ linkId: '507f1f77bcf86cd799439011', order: 1 }] })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('RELATIONSHIP_ORDER_UNSUPPORTED')
    })

    it('404 RELATIONSHIP_NOT_FOUND for a relationship of another table', async () => {
      const { cookies } = await seedTaggedClient()

      const response = await supertest(kernel.server)
        .patch(
          '/tables/clientes/relationships/507f1f77bcf86cd799439011/links/reorder',
        )
        .set('Cookie', cookies)
        .send({ items: [{ linkId: '507f1f77bcf86cd799439011', order: 1 }] })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .patch(
          '/tables/clientes/relationships/507f1f77bcf86cd799439011/links/reorder',
        )
        .send({ items: [] })

      expect(response.statusCode).toBe(401)
    })
  })
})

describe('E2E Relationship Reorder refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('answers 422 VALIDATION_ERROR for an empty list', async () => {
    const fixture = await seedTaggedClient()

    const response = await supertest(kernel.server)
      .patch(
        `/tables/clientes/relationships/${fixture.relationshipId}/links/reorder`,
      )
      .set('Cookie', fixture.cookies)
      .send({ items: [] })

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.errors).toHaveProperty('items')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the order', async () => {
    const fixture = await seedTaggedClient()
    const linkIds = await listedTagLinkIds(fixture)
    const before = await Promise.all(
      linkIds.map(
        async (linkId) =>
          (
            await orFail(
              stores.relationshipLinks.findById(fixture.relationshipId, linkId),
            )
          ).order,
      ),
    )
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    await bindTagViewer(viewer.permissions)

    const response = await supertest(kernel.server)
      .patch(
        `/tables/clientes/relationships/${fixture.relationshipId}/links/reorder`,
      )
      .set('Cookie', viewer.cookies)
      .send({
        items: linkIds.map((linkId, index) => ({ linkId, order: 50 + index })),
      })

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    for (const [index, linkId] of linkIds.entries()) {
      const stored = await orFail(
        stores.relationshipLinks.findById(fixture.relationshipId, linkId),
      )
      expect(stored.order).toBe(before[index])
    }
  })
})

/**
 * The N:N reordering of the API suite (REL-02): swaps the order and the listing
 * follows it; a negative order and a malformed definition are refused.
 */
describe('E2E Relationship Reorder N:N', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('swaps the order and the listing follows; a negative order and a malformed definition 422', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionCoursesStudents(cookies)
    const linkTo = async (course: string): Promise<string> => {
      const created = await supertest(kernel.server)
        .post(`/tables/${env.alunos.slug}/relationships/${env.relId}/links`)
        .set('Cookie', cookies)
        .send({ side: 'source', recordId: env.A1, otherId: course })
        .expect(201)
      return String(created.body._id)
    }
    const L1 = await linkTo(env.C1)
    const L2 = await linkTo(env.C2)
    const reorder = (relId: string, items: object[]): supertest.Test =>
      supertest(kernel.server)
        .patch(
          `/tables/${env.alunos.slug}/relationships/${relId}/links/reorder`,
        )
        .set('Cookie', cookies)
        .send({ items })

    const swapped = await reorder(env.relId, [
      { linkId: L2, order: 0 },
      { linkId: L1, order: 1 },
    ])
    const listed = await supertest(kernel.server)
      .get(`/tables/${env.alunos.slug}/relationships/${env.relId}/links`)
      .query({ side: 'source', recordId: env.A1 })
      .set('Cookie', cookies)
    const negative = await reorder(env.relId, [{ linkId: L1, order: -1 }])
    const malformed = await reorder('abc', [{ linkId: L1, order: 0 }])

    expect(swapped.statusCode).toBe(204)
    expect(listed.body.data.map((item: { _id: string }) => item._id)).toEqual([
      L2,
      L1,
    ])
    for (const refused of [negative, malformed]) {
      expect(refused.statusCode).toBe(422)
      expect(refused.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
