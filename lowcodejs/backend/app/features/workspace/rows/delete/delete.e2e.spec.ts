import {
  TABLE_PERMISSION,
  TABLE_PROFILE,
  TablePresets,
} from '@lowcodejs/shared'
import type { Table, TablePermissions, ValueOf } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  groupBinding,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import {
  provisionParentChild,
  relateTables,
  trashRow,
} from '#tests/relationship-api-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  addRow,
  MINIMAL_TABLE_PUT,
  provisionProfileTable,
  provisionTable,
} from '#tests/table-api-fixtures'
import { seedUnreadableRow } from '#tests/table-seed-fixtures'
import { rowCollection, seedTable } from '#tests/table-seed-fixtures'

describe('E2E Table Row Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('DELETE /tables/:slug/rows/:_id', () => {
    it('must delete the row successfully', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      await seedTable({
        owner: user._id,
        // The seed schema does not bring the natives; the trash needs the path.
        withTrash: true,
      })

      const createResponse = await supertest(kernel.server)
        .post('/tables/products/rows')
        .set('Cookie', cookies)
        .send({ name: 'Product 1' })

      const rowId = createResponse.body._id

      // Active: only from the trash.
      const active = await supertest(kernel.server)
        .delete(`/tables/products/rows/${rowId}`)
        .set('Cookie', cookies)
      expect(active.statusCode).toBe(409)
      expect(active.body.code).toBe('ROW_NOT_ARCHIVED')

      await supertest(kernel.server)
        .patch(`/tables/products/rows/${rowId}/archive`)
        .set('Cookie', cookies)

      const response = await supertest(kernel.server)
        .delete(`/tables/products/rows/${rowId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })
  })
})

describe('E2E Row Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  /** The `products` table with one row made by the route. */
  async function seedRow(permissions?: TablePermissions): Promise<{
    cookies: string[]
    table: Table
    rowId: string
  }> {
    const owner = await createAuthenticatedUser()
    const { table } = await seedTable({
      owner: owner.user._id,
      withTrash: true,
      ...(permissions && { permissions }),
    })
    const created = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', owner.cookies)
      .send({ name: 'Product 1' })
    expect(created.statusCode).toBe(201)
    return { cookies: owner.cookies, table, rowId: String(created.body._id) }
  }

  async function trashedAtOf(table: Table, rowId: string): Promise<unknown> {
    const doc = await (await rowCollection(table)).findOne({ _id: rowId })
    return doc?.trashedAt ?? null
  }

  async function seedViewer(
    permission: ValueOf<typeof TABLE_PERMISSION>,
  ): Promise<{ cookies: string[]; groupId: string }> {
    const viewer = await createAuthenticatedUserInGroup({
      groupSlug: 'LEITOR',
      groupName: 'Leitor',
      permissionSlugs: [TABLE_PERMISSION.VIEW_TABLE, permission],
    })
    return { cookies: viewer.cookies, groupId: viewer.groupId }
  }

  it('answers 404 ROW_NOT_FOUND for an id that does not exist', async () => {
    const { cookies } = await seedRow()

    const response = await supertest(kernel.server)
      .delete('/tables/products/rows/507f1f77bcf86cd799439011')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })

  it('answers 403 INSUFFICIENT_PERMISSIONS to a viewer and keeps the row', async () => {
    const viewer = await seedViewer(TABLE_PERMISSION.REMOVE_ROW)
    const { cookies, table, rowId } = await seedRow(
      groupBinding(viewer.groupId, [TABLE_PERMISSION.VIEW_TABLE]),
    )
    await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server)
      .delete(`/tables/products/rows/${rowId}`)
      .set('Cookie', viewer.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(await trashedAtOf(table, rowId)).not.toBeNull()
  })

  // REMOVE_ROW sends to the trash; only the MASTER deletes for good.
  it('answers 403 PERMANENT_DELETE_MASTER_ONLY to a non-MASTER with REMOVE_ROW', async () => {
    const remover = await seedViewer(TABLE_PERMISSION.REMOVE_ROW)
    const { cookies, table, rowId } = await seedRow(
      groupBinding(remover.groupId, [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.REMOVE_ROW,
      ]),
    )
    await supertest(kernel.server)
      .patch(`/tables/products/rows/${rowId}/archive`)
      .set('Cookie', cookies)

    const response = await supertest(kernel.server)
      .delete(`/tables/products/rows/${rowId}`)
      .set('Cookie', remover.cookies)

    expect(response.statusCode).toBe(403)
    expect(response.body.code).toBe('PERMANENT_DELETE_MASTER_ONLY')
    expect(await trashedAtOf(table, rowId)).not.toBeNull()
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/tables/products/rows/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })

  it('UPDATE_ROW sends to the trash and restores, but only REMOVE_ROW deletes', async () => {
    const editor = await seedViewer(TABLE_PERMISSION.UPDATE_ROW)
    const { rowId } = await seedRow(
      groupBinding(editor.groupId, [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
      ]),
    )
    const path = `/tables/products/rows/${rowId}`

    const trashed = await supertest(kernel.server)
      .patch(`${path}/archive`)
      .set('Cookie', editor.cookies)
    const deleted = await supertest(kernel.server)
      .delete(path)
      .set('Cookie', editor.cookies)
    const restored = await supertest(kernel.server)
      .patch(`${path}/unarchive`)
      .set('Cookie', editor.cookies)

    expect(trashed.statusCode).toBe(200)
    expect(deleted.statusCode).toBe(403)
    expect(deleted.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(restored.statusCode).toBe(200)
  })
})

/**
 * The deletion of the API suite (ROW-05) over the table created through the route: it vanishes
 * for good, stays in the audit, refuses a malformed id and respects the profile.
 */
describe('E2E Row Delete lifecycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  function call(
    method: 'patch' | 'delete' | 'get',
    path: string,
    cookies: string[],
  ): supertest.Test {
    return supertest(kernel.server)[method](path).set('Cookie', cookies)
  }

  it('deletes from the trash, vanishes from the detail and stays in the audit; malformed id 422', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Apagar')
    const id = await addRow(cookies, table.slug, { nome: 'vai sumir' })
    const path = `/tables/${table.slug}/rows/${id}`
    await call('patch', `${path}/archive`, cookies).expect(200)

    const deleted = await call('delete', path, cookies)
    const shown = await call('get', path, cookies)
    const again = await call('delete', path, cookies)
    const malformed = await call(
      'delete',
      `/tables/${table.slug}/rows/abc`,
      cookies,
    )

    expect(deleted.statusCode).toBe(204)
    expect(shown.statusCode).toBe(404)
    expect(shown.body.code).toBe('ROW_NOT_FOUND')
    expect(again.statusCode).toBe(404)
    expect(again.body.code).toBe('ROW_NOT_FOUND')
    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    await vi.waitFor(async () => {
      const logs = await supertest(kernel.server)
        .get('/logs/paginated')
        .query({ objects: 'ROW', actions: 'DELETE', search: id })
        .set('Cookie', cookies)
      const entry = logs.body.data.find(
        (log: { object_id: string }) => log.object_id === id,
      )
      expect(entry).toBeDefined()
      expect(entry.creator._id).toBe(user._id)
    })
  })

  it('CONTRIBUTOR does not delete the foreign row, nor the EDITOR (MASTER only)', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionProfileTable(cookies, 'Perfis Apagar')
    const id = await addRow(cookies, table.slug, { nome: 'alheia' })
    const path = `/tables/${table.slug}/rows/${id}`
    await call('patch', `${path}/archive`, cookies).expect(200)
    const { contributor, viewer, editor } = table.actors

    const byContributor = await call('delete', path, contributor.cookies)
    const missing = await call(
      'delete',
      `/tables/${table.slug}/rows/507f1f77bcf86cd799439011`,
      contributor.cookies,
    )
    const byViewer = await call('delete', path, viewer.cookies)
    const byEditor = await call('delete', path, editor.cookies)

    expect(byContributor.statusCode).toBe(403)
    expect(byContributor.body.code).toBe('OWN_ROW_ONLY')
    expect(missing.statusCode).toBe(404)
    expect(missing.body.code).toBe('ROW_NOT_FOUND')
    expect(byViewer.statusCode).toBe(403)
    expect(byViewer.body.code).toBe('INSUFFICIENT_PERMISSIONS')
    expect(byEditor.statusCode).toBe(403)
    expect(byEditor.body.code).toBe('PERMANENT_DELETE_MASTER_ONLY')
  })
})

/**
 * The relationship onDelete when deleting the row (REL-04 of the API suite):
 * SET_NULL clears the children FK, CASCADE deletes them (and does not override
 * whoever cannot remove on the child table), RESTRICT blocks parent and child,
 * including on N:N and with the child in the trash.
 */
describe('E2E Row Delete relationship onDelete', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function remove(cookies: string[], slug: string, id: string): supertest.Test {
    return supertest(kernel.server)
      .delete(`/tables/${slug}/rows/${id}`)
      .set('Cookie', cookies)
  }

  function read(cookies: string[], slug: string, id: string): supertest.Test {
    return supertest(kernel.server)
      .get(`/tables/${slug}/rows/${id}`)
      .set('Cookie', cookies)
  }

  it('SET_NULL clears the children FK and CASCADE deletes them', async () => {
    const { cookies } = await createAuthenticatedUser()
    const nulled = await provisionParentChild(cookies, 'SET_NULL')
    const cascaded = await provisionParentChild(cookies, 'CASCADE')
    await trashRow(cookies, nulled.pai.slug, nulled.P)
    await trashRow(cookies, cascaded.pai.slug, cascaded.P)

    await remove(cookies, nulled.pai.slug, nulled.P).expect(204)
    await remove(cookies, cascaded.pai.slug, cascaded.P).expect(204)

    for (const child of [nulled.F1, nulled.F2]) {
      const shown = await read(cookies, nulled.filho.slug, child)
      expect(shown.body.pai).toEqual([])
    }
    for (const child of [cascaded.F1, cascaded.F2]) {
      const shown = await read(cookies, cascaded.filho.slug, child)
      expect(shown.statusCode).toBe(404)
      expect(shown.body.code).toBe('ROW_NOT_FOUND')
    }
  })

  it('CASCADE does not delete a child of a table where the actor does not remove', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionParentChild(cookies, 'CASCADE')
    const editor = await createAuthenticatedUserInGroup({
      groupSlug: 'editor-pai',
      groupName: 'Editor do pai',
      permissionSlugs: [
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.UPDATE_ROW,
        TABLE_PERMISSION.REMOVE_ROW,
      ],
      email: 'editor-pai@lowcodejs.test',
    })
    await stores.tables.collection().updateOne(
      { slug: env.pai.slug },
      {
        $set: {
          members: [{ user: editor.user._id, profile: TABLE_PROFILE.EDITOR }],
        },
      },
    )
    await supertest(kernel.server)
      .put(`/tables/${env.filho.slug}`)
      .set('Cookie', cookies)
      .send({
        name: env.filho.slug,
        ...MINIMAL_TABLE_PUT,
        permissions: {
          ...TablePresets.defaultPermissions(null),
          ...groupBinding(editor.groupId, [
            TABLE_PERMISSION.VIEW_TABLE,
            TABLE_PERMISSION.VIEW_ROW,
          ]),
        },
      })
      .expect(200)
    await trashRow(cookies, env.pai.slug, env.P)

    const response = await remove(editor.cookies, env.pai.slug, env.P)

    expect(response.statusCode).toBe(403)
    for (const child of [env.F1, env.F2])
      expect((await read(cookies, env.filho.slug, child)).statusCode).toBe(200)
  })

  it('RESTRICT blocks parent and child, even with the child in the trash, and the row comes back from the trash', async () => {
    const { cookies } = await createAuthenticatedUser()
    const env = await provisionParentChild(cookies, 'RESTRICT')
    const trashedChildren = await provisionParentChild(
      cookies,
      'RESTRICT',
      'Lixeira',
    )
    await trashRow(cookies, env.pai.slug, env.P)
    await trashRow(cookies, env.filho.slug, env.F1)
    for (const child of [trashedChildren.F1, trashedChildren.F2])
      await trashRow(cookies, trashedChildren.filho.slug, child)
    await trashRow(cookies, trashedChildren.pai.slug, trashedChildren.P)

    const parent = await remove(cookies, env.pai.slug, env.P)
    const child = await remove(cookies, env.filho.slug, env.F1)
    const parentOfTrashed = await remove(
      cookies,
      trashedChildren.pai.slug,
      trashedChildren.P,
    )
    await supertest(kernel.server)
      .patch(`/tables/${env.pai.slug}/rows/${env.P}/unarchive`)
      .set('Cookie', cookies)
      .expect(200)

    for (const response of [parent, child]) {
      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('RELATIONSHIP_DELETE_RESTRICT')
    }
    expect(parentOfTrashed.statusCode).toBe(409)
    expect((await read(cookies, env.pai.slug, env.P)).statusCode).toBe(200)
  })

  it('N:N RESTRICT: with a link 409, without a link 200', async () => {
    const { cookies } = await createAuthenticatedUser()
    const cursos = await provisionTable(cookies, 'NN Restrict C')
    const alunos = await provisionTable(cookies, 'NN Restrict A')
    await relateTables(cookies, alunos, cursos, {
      name: 'Cursos',
      multiple: true,
      onDelete: 'RESTRICT',
    })
    const C1 = await addRow(cookies, cursos.slug, { nome: 'C1' })
    const C2 = await addRow(cookies, cursos.slug, { nome: 'C2' })
    await addRow(cookies, alunos.slug, { nome: 'A', cursos: [C1] })
    await trashRow(cookies, cursos.slug, C1)
    await trashRow(cookies, cursos.slug, C2)

    const linked = await remove(cookies, cursos.slug, C1)
    const free = await remove(cookies, cursos.slug, C2)

    expect(linked.statusCode).toBe(409)
    expect(linked.body.code).toBe('RELATIONSHIP_DELETE_RESTRICT')
    expect(free.statusCode).toBe(204)
  })
})

/**
 * `_standards/backend.md` §4.6: a row the actor cannot read answers exactly as a
 * missing one, before any 403/409 that would confirm it exists.
 */
describe('E2E Row Delete on a row the actor cannot read', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('answers 404 ROW_NOT_FOUND to a member with REMOVE_ROW outside the private channel, not the 409 of a live row', async () => {
    const { outsider, rowId } = await seedUnreadableRow([
      TABLE_PERMISSION.REMOVE_ROW,
    ])

    const response = await supertest(kernel.server)
      .delete(`/tables/canais/rows/${rowId}`)
      .set('Cookie', outsider)

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('ROW_NOT_FOUND')
  })
})
