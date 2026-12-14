import { TABLE_PERMISSION, TABLE_PROFILE } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createIsolatedWorkspace,
  createTableViewer,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { itemAt } from '#tests/item-fixtures'
import {
  bindTagViewer,
  clearRowAccess,
  editorOfAuthorsOnly,
  hideRowsOfOthers,
  listedTagLinkIds,
  PIVOT_CAPABILITIES,
  provisionAuthorsBooks,
  relateTables,
  seedPivotRelationship,
  seedTaggedClient,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import { addRow, provisionTable } from '#tests/table-api-fixtures'

/**
 * `linkId` checked against the route's relationship.
 *
 * `unlink` only filtered by `_id`: with access to **one**
 * relationship one could delete and reorder the link of any other of the
 * same environment, just by swapping the id in the URL. `RelationshipLink` carries the scope
 * plugin, so the reach stopped at the environment — and it is inside it that the
 * relationships the account cannot touch are.
 */
describe('E2E Relationship Link Ownership', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true, workspaces: true })
  })

  it('does not delete the link of another relationship', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'link-alpha',
      permissionSlugs: PIVOT_CAPABILITIES,
    })

    const meu = await seedPivotRelationship(alpha, 'Meu')
    const alheio = await seedPivotRelationship(alpha, 'Alheio')

    const response = await supertest(kernel.server)
      .delete(
        `/tables/${meu.tableSlug}/relationships/${meu.relationshipId}/links/${alheio.linkId}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_LINK_NOT_FOUND')

    // Inside the environment plane: in Postgres the link lives in its
    // schema, and the maintenance plane sees no schema in particular.
    const survivor = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () =>
        stores.relationshipLinks.findById(alheio.relationshipId, alheio.linkId),
    )
    expect(survivor).not.toBeNull()
  })

  it('deletes the link of the relationship itself', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'link-alpha-proprio',
      permissionSlugs: PIVOT_CAPABILITIES,
    })

    const meu = await seedPivotRelationship(alpha, 'Meu')

    const response = await supertest(kernel.server)
      .delete(
        `/tables/${meu.tableSlug}/relationships/${meu.relationshipId}/links/${meu.linkId}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(204)

    const removed = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => stores.relationshipLinks.findById(meu.relationshipId, meu.linkId),
    )
    expect(removed).toBeNull()
  })

  it('does not undo an N:N link when the actor cannot update the opposite table', async () => {
    const alpha = await createIsolatedWorkspace({
      slug: 'link-alpha-oposta',
      permissionSlugs: PIVOT_CAPABILITIES,
    })

    const meu = await seedPivotRelationship(alpha, 'Meu')

    // The opposite table changes owner: the actor keeps UPDATE_ROW on the
    // route table and has nothing on the other side of the link.
    await TenantScope.runWithWorkspaceScope(alpha.workspace, async () => {
      const definition = await stores.relationshipDefinitions
        .collection()
        .findOne({ _id: meu.relationshipId })
      expect(definition).not.toBeNull()
      await stores.tables
        .collection()
        .updateOne(
          { _id: String(definition?.target.table._id) },
          { $set: { owner: new ObjectId(), members: [], permissions: null } },
        )
    })

    const response = await supertest(kernel.server)
      .delete(
        `/tables/${meu.tableSlug}/relationships/${meu.relationshipId}/links/${meu.linkId}`,
      )
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    // The opposite table is one the actor reaches by no action: 404.
    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('TABLE_NOT_FOUND')

    const survivor = await TenantScope.runWithWorkspaceScope(
      alpha.workspace,
      () => stores.relationshipLinks.findById(meu.relationshipId, meu.linkId),
    )
    expect(survivor).not.toBeNull()
  })

  // UPDATE_ROW in OWN (CONTRIBUTOR) was not passed to the unlink, so
  // a contributor removed links from rows other users created.
  it('own-only contributor cannot unlink a row created by someone else', async () => {
    const {
      cookies,
      relationshipId,
      clienteId: customerId,
    } = await seedTaggedClient()
    const contributor = await createAuthenticatedUserInGroup({
      groupSlug: 'registered',
      groupName: 'Registered',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ],
    })
    await stores.tables.collection().updateOne(
      { slug: 'clientes' },
      {
        $set: {
          members: [
            {
              user: contributor.user._id,
              profile: TABLE_PROFILE.CONTRIBUTOR,
            },
          ],
        },
      },
    )
    const links = await supertest(kernel.server)
      .get(`/tables/clientes/relationships/${relationshipId}/links`)
      .query({ side: 'source', recordId: customerId, page: 1, perPage: 10 })
      .set('Cookie', cookies)
    expect(links.statusCode).toBe(200)
    const linkId = String(links.body.data[0]._id)

    const response = await supertest(kernel.server)
      .delete(
        `/tables/clientes/relationships/${relationshipId}/links/${linkId}`,
      )
      .set('Cookie', contributor.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('OWN_ROW_ONLY')
    const kept = await stores.relationshipLinks.findById(relationshipId, linkId)
    expect(kept).not.toBeNull()
  })
})

describe('E2E Relationship Unlink refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('answers the second unlink with 404 RELATIONSHIP_LINK_NOT_FOUND', async () => {
    const fixture = await seedTaggedClient()
    const linkId = itemAt(await listedTagLinkIds(fixture), 0)
    const url = `/tables/clientes/relationships/${fixture.relationshipId}/links/${linkId}`

    const first = await supertest(kernel.server)
      .delete(url)
      .set('Cookie', fixture.cookies)
    expect(first.statusCode).toBe(204)

    const second = await supertest(kernel.server)
      .delete(url)
      .set('Cookie', fixture.cookies)

    expect(second.statusCode).toBe(404)
    expect(second.body.code).toBe('RELATIONSHIP_LINK_NOT_FOUND')
    expect(await listedTagLinkIds(fixture)).toHaveLength(1)
  })

  it('answers 404 RELATIONSHIP_NOT_FOUND for a relationship that does not exist', async () => {
    const fixture = await seedTaggedClient()
    const linkId = itemAt(await listedTagLinkIds(fixture), 0)

    const response = await supertest(kernel.server)
      .delete(
        `/tables/clientes/relationships/507f1f77bcf86cd799439011/links/${linkId}`,
      )
      .set('Cookie', fixture.cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('RELATIONSHIP_NOT_FOUND')
    expect(await listedTagLinkIds(fixture)).toHaveLength(2)
  })

  it('answers 422 VALIDATION_ERROR for a malformed link id', async () => {
    const fixture = await seedTaggedClient()

    const response = await supertest(kernel.server)
      .delete(
        `/tables/clientes/relationships/${fixture.relationshipId}/links/nao-e-um-id`,
      )
      .set('Cookie', fixture.cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the link', async () => {
    const fixture = await seedTaggedClient()
    const linkId = itemAt(await listedTagLinkIds(fixture), 0)
    const viewer = await createTableViewer([TABLE_PERMISSION.UPDATE_ROW])
    await bindTagViewer(viewer.permissions)

    const response = await supertest(kernel.server)
      .delete(
        `/tables/clientes/relationships/${fixture.relationshipId}/links/${linkId}`,
      )
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    const kept = await stores.relationshipLinks.findById(
      fixture.relationshipId,
      linkId,
    )
    expect(kept).not.toBeNull()
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/tables/clientes/relationships/507f1f77bcf86cd799439011/links/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })
})

/**
 * The 1:N unlink through the FK of the API suite (REL-01): clears the owner row FK,
 * refuses a non-existent link, a required side and whoever does not edit the owner table.
 */
describe('E2E Relationship Unlink by FK', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function unlink(
    cookies: string[],
    slug: string,
    relId: string,
    linkId: string,
  ): supertest.Test {
    return supertest(kernel.server)
      .delete(`/tables/${slug}/relationships/${relId}/links/${linkId}`)
      .set('Cookie', cookies)
  }

  it('clears the owner row FK; non-existent link 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)

    const removed = await unlink(cookies, env.livros.slug, env.relId, env.L1)
    const missing = await unlink(
      cookies,
      env.livros.slug,
      env.relId,
      '507f1f77bcf86cd799439011',
    )
    const row = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}/rows/${env.L1}`)
      .set('Cookie', cookies)

    expect(removed.statusCode).toBe(204)
    expect(row.body.autor).toEqual([])
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('RELATIONSHIP_LINK_NOT_FOUND')
  })

  it('without UPDATE_ROW on the FK owner table 403 and the FK stays', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionAuthorsBooks(cookies)
    const editor = await editorOfAuthorsOnly(cookies, env)

    const response = await unlink(
      editor.cookies,
      env.autores.slug,
      env.relId,
      env.L1,
    )
    const row = await supertest(kernel.server)
      .get(`/tables/${env.livros.slug}/rows/${env.L1}`)
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(row.body.autor.map((item: { _id: string }) => item._id)).toEqual([
      env.A1,
    ])
  })

  it('a required owner side blocks the unlink with 400 RELATIONSHIP_REQUIRED', async () => {
    const { cookies } = await createAuthenticatedUser()
    const autores = await provisionTable(cookies, 'Autores Req')
    const livros = await provisionTable(cookies, 'Livros Req')
    const { relId } = await relateTables(cookies, livros, autores, {
      name: 'Autor',
      required: true,
    })
    const author = await addRow(cookies, autores.slug, { nome: 'A' })
    const book = await addRow(cookies, livros.slug, {
      nome: 'L',
      autor: [author],
    })

    const response = await unlink(cookies, livros.slug, relId, book)

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('RELATIONSHIP_REQUIRED')
  })
})

/**
 * The required N:N unlink of the API suite (REL-02): the record does not stay
 * without a link.
 */
describe('E2E Relationship Unlink N:N required', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  it('N:N obrigatorio responde 400 RELATIONSHIP_REQUIRED', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cursos = await provisionTable(cookies, 'Cursos Req')
    const alunos = await provisionTable(cookies, 'Alunos Req')
    const { relId } = await relateTables(cookies, alunos, cursos, {
      name: 'Cursos',
      multiple: true,
      required: true,
    })
    const course = await addRow(cookies, cursos.slug, { nome: 'C' })
    const student = await addRow(cookies, alunos.slug, {
      nome: 'A',
      cursos: [course],
    })
    const listed = await supertest(kernel.server)
      .get(`/tables/${alunos.slug}/relationships/${relId}/links`)
      .query({ side: 'source', recordId: student })
      .set('Cookie', cookies)

    const response = await supertest(kernel.server)
      .delete(
        `/tables/${alunos.slug}/relationships/${relId}/links/${listed.body.data[0]._id}`,
      )
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(400)
    expect(response.body.code).toBe('RELATIONSHIP_REQUIRED')
  })
})

/**
 * `backend.md` §4.6: the own-only contributor does not see the customer of
 * someone else once `clientes` is bound to the row guard, so unlinking it
 * answers like a link that does not exist, not 403 OWN_ROW_ONLY.
 */
describe('E2E Relationship Unlink hidden row', () => {
  beforeEach(async () => {
    await resetTableSuite({ relationships: true })
    await clearRowAccess()
  })

  afterEach(async () => {
    await clearRowAccess()
  })

  it('answers own-only on a hidden route row like a missing link and keeps it', async () => {
    const {
      cookies,
      relationshipId,
      clienteId: customerId,
    } = await seedTaggedClient()
    const contributor = await createAuthenticatedUserInGroup({
      groupSlug: 'registered',
      groupName: 'Registered',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ],
    })
    const customers = await stores.tables.collection().findOneAndUpdate(
      { slug: 'clientes' },
      {
        $set: {
          members: [
            {
              user: contributor.user._id,
              profile: TABLE_PROFILE.CONTRIBUTOR,
            },
          ],
        },
      },
    )
    const links = await supertest(kernel.server)
      .get(`/tables/clientes/relationships/${relationshipId}/links`)
      .query({ side: 'source', recordId: customerId, page: 1, perPage: 10 })
      .set('Cookie', cookies)
    expect(links.statusCode).toBe(200)
    const linkId = String(links.body.data[0]._id)
    await hideRowsOfOthers(cookies, String(customers?._id))

    const unlink = (id: string): supertest.Test =>
      supertest(kernel.server)
        .delete(`/tables/clientes/relationships/${relationshipId}/links/${id}`)
        .set('Cookie', contributor.cookies)
    const missing = await unlink(new ObjectId().toString())
    const hidden = await unlink(linkId)

    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('RELATIONSHIP_LINK_NOT_FOUND')
    expect(hidden.statusCode).toBe(missing.statusCode)
    expect(hidden.body.code).toBe(missing.body.code)
    expect(hidden.body.message).toBe(missing.body.message)
    const kept = await stores.relationshipLinks.findById(relationshipId, linkId)
    expect(kept).not.toBeNull()
  })
})
