import {
  FIELD_TYPE,
  PERMISSION_TARGET,
  TABLE_STYLE,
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
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * The Documents table with two folders, "RH" (closed by the spec) and
 * "Publico", and a reader of another group who sees the table and the rows.
 */
async function seedFolders(): Promise<{
  owner: string[]
  reader: string[]
  readerGroup: string
  fieldId: string
  ids: { rh: string; publico: string; solto: string }
}> {
  const owner = await createAuthenticatedUser()
  const reader = await createAuthenticatedUserInGroup({
    groupSlug: 'leitor-docs',
    groupName: 'Leitor de documentos',
    permissionSlugs: ['VIEW_TABLE', 'VIEW_ROW', 'UPDATE_ROW'],
  })
  const { fields } = await seedTable({
    owner: owner.user._id.toString(),
    style: TABLE_STYLE.FILES,
    permissions: {
      ...TablePresets.defaultPermissions(null),
      ...groupBinding(reader.groupId, ['VIEW_TABLE', 'VIEW_ROW', 'UPDATE_ROW']),
    },
    fields: [
      fieldPayload({ name: 'Nome', slug: 'nome' }),
      fieldPayload({
        name: 'Pastas',
        slug: 'pastas',
        type: FIELD_TYPE.CATEGORY,
        multiple: true,
        category: [
          { id: 'rh', label: 'RH', children: [] },
          { id: 'publico', label: 'Público', children: [] },
        ],
      }),
    ],
  })
  const fieldId = String(fields.find((field) => field.slug === 'pastas')?._id)

  async function create(nome: string, pastas: string[]): Promise<string> {
    const response = await supertest(kernel.server)
      .post('/tables/products/rows')
      .set('Cookie', owner.cookies)
      .send({ nome, pastas })
    return String(response.body._id)
  }

  return {
    owner: owner.cookies,
    reader: reader.cookies,
    readerGroup: reader.groupId,
    fieldId,
    ids: {
      rh: await create('Holerite', ['rh']),
      publico: await create('Manual', ['publico']),
      solto: await create('Rascunho', []),
    },
  }
}

async function listedIds(cookies: string[]): Promise<string[]> {
  const response = await supertest(kernel.server)
    .get('/tables/products/rows/paginated')
    .set('Cookie', cookies)
  const rows: Array<{ _id: string }> = response.body.data ?? []
  return rows.map((row) => String(row._id)).sort()
}

describe('E2E Table Field Category Permissions Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  it('closing a folder hides its items from another group, and not the rest', async () => {
    const { owner, reader, fieldId, ids } = await seedFolders()
    expect(await listedIds(reader)).toEqual(
      [ids.rh, ids.publico, ids.solto].sort(),
    )

    const response = await supertest(kernel.server)
      .put(`/tables/products/fields/${fieldId}/category/rh/permissions`)
      .set('Cookie', owner)
      .send({
        VIEW_ROW: { kind: PERMISSION_TARGET.NOBODY, group: null },
      })
    expect(response.statusCode).toBe(200)

    expect(await listedIds(reader)).toEqual([ids.publico, ids.solto].sort())
    const hidden = await supertest(kernel.server)
      .get(`/tables/products/rows/${ids.rh}`)
      .set('Cookie', reader)
    expect(hidden.statusCode).toBe(404)
  })

  it('the group of the binding still sees the folder', async () => {
    const { owner, reader, readerGroup, fieldId, ids } = await seedFolders()

    await supertest(kernel.server)
      .put(`/tables/products/fields/${fieldId}/category/rh/permissions`)
      .set('Cookie', owner)
      .send({
        VIEW_ROW: { kind: PERMISSION_TARGET.GROUP, group: readerGroup },
      })

    expect(await listedIds(reader)).toContain(ids.rh)
  })

  it('editing an item of a folder closed for edition is refused', async () => {
    const { owner, reader, fieldId, ids } = await seedFolders()

    await supertest(kernel.server)
      .put(`/tables/products/fields/${fieldId}/category/rh/permissions`)
      .set('Cookie', owner)
      .send({
        UPDATE_ROW: { kind: PERMISSION_TARGET.NOBODY, group: null },
      })

    const response = await supertest(kernel.server)
      .put(`/tables/products/rows/${ids.rh}`)
      .set('Cookie', reader)
      .send({ nome: 'Trocado' })
    expect(response.statusCode).toBe(403)

    const moved = await supertest(kernel.server)
      .put(`/tables/products/rows/${ids.publico}`)
      .set('Cookie', reader)
      .send({ pastas: ['rh'] })
    expect(moved.statusCode).toBe(403)
  })

  it('the full field edit keeps the folder permissions', async () => {
    const { owner, reader, fieldId, ids } = await seedFolders()
    await supertest(kernel.server)
      .put(`/tables/products/fields/${fieldId}/category/rh/permissions`)
      .set('Cookie', owner)
      .send({
        VIEW_ROW: { kind: PERMISSION_TARGET.NOBODY, group: null },
      })

    // Rename through the whole tree, without `permissions` in the body.
    await supertest(kernel.server)
      .patch(`/tables/products/fields/${fieldId}/category/rh`)
      .set('Cookie', owner)
      .send({ label: 'Recursos Humanos' })

    expect(await listedIds(reader)).not.toContain(ids.rh)
  })

  it('answers 403 to who has no UPDATE_TABLE', async () => {
    const { reader, fieldId } = await seedFolders()

    const response = await supertest(kernel.server)
      .put(`/tables/products/fields/${fieldId}/category/rh/permissions`)
      .set('Cookie', reader)
      .send({
        VIEW_ROW: { kind: PERMISSION_TARGET.PUBLIC, group: null },
      })

    expect(response.statusCode).toBe(403)
  })
})
