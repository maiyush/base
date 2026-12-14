import { FIELD_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedStorage, stores } from '#tests/stores-fixtures'
import { addField, addRow, provisionTable } from '#tests/table-api-fixtures'
import {
  fieldPayload,
  rowCollection,
  seedTable,
} from '#tests/table-seed-fixtures'
import {
  resetUploadSuite,
  startUpload,
  uploadFile,
} from '#tests/upload-fixtures'

describe('E2E Storage Delete Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.storages.collection().deleteMany({})
  })

  describe('DELETE /storage/:_id', () => {
    it('must delete the file successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      const storage = await seedStorage({
        url: '/uploads/test.txt',
      })

      const response = await supertest(kernel.server)
        .delete(`/storage/${storage._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.message).toBe('Arquivo deletado com sucesso')
    })

    /**
     * The removal is permanent -- the record leaves the database along with the binary --
     * and any authenticated user reached anyone else's file.
     */
    it('does not let whoever is neither owner nor privileged delete', async () => {
      const owner = await createAuthenticatedUser()
      const intruder = await createAuthenticatedUserInGroup({
        groupSlug: 'colaborador',
        groupName: 'Colaborador',
        permissionSlugs: [],
      })

      const storage = await seedStorage({
        filename: 'do-outro.txt',
        owner: owner.user._id,
      })

      const response = await supertest(kernel.server)
        .delete(`/storage/${storage._id}`)
        .set('Cookie', intruder.cookies)

      // 404 and not 403: saying "forbidden" would confirm the file exists.
      expect(response.statusCode).toBe(404)
      expect(
        await stores.storages.collection().findOne({ _id: storage._id }),
      ).not.toBeNull()
    })

    /**
     * The record leaves the database along with the binary, and no row kept a
     * back-reference: without the question, the attachment of a live row vanished and it
     * stayed with an id that no longer resolves.
     */
    it('refuses to delete a file a row still references', async () => {
      const { user, cookies } = await createAuthenticatedUser()

      const storage = await seedStorage({
        filename: 'anexo-em-uso.txt',
        owner: user._id,
      })

      const { table } = await seedTable({
        owner: user._id,
        slug: 'contratos',
        name: 'Contratos',
        fields: [
          fieldPayload({
            name: 'Anexo',
            slug: 'anexo',
            type: FIELD_TYPE.FILE,
          }),
        ],
      })

      await (
        await rowCollection(table)
      ).insertOne({ anexo: [storage._id.toString()] })

      const response = await supertest(kernel.server)
        .delete(`/storage/${storage._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('STORAGE_IN_USE')
      expect(
        await stores.storages.collection().findOne({ _id: storage._id }),
      ).not.toBeNull()
    })
  })
})

describe('E2E Storage Delete refusals', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.storages.collection().deleteMany({})
  })

  it('answers a missing id with the same 404 a stranger gets', async () => {
    const owner = await createAuthenticatedUser()
    const intruder = await createAuthenticatedUserInGroup({
      groupSlug: 'colaborador',
      groupName: 'Colaborador',
      permissionSlugs: [],
    })
    const storage = await seedStorage({
      filename: 'do-outro.txt',
      owner: owner.user._id,
    })

    const foreign = await supertest(kernel.server)
      .delete(`/storage/${storage._id}`)
      .set('Cookie', intruder.cookies)
    const missing = await supertest(kernel.server)
      .delete('/storage/507f1f77bcf86cd799439011')
      .set('Cookie', intruder.cookies)

    expect(missing.statusCode).toBe(404)
    expect(missing.body).toEqual(foreign.body)
  })

  it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
    const { cookies } = await createAuthenticatedUser()

    const response = await supertest(kernel.server)
      .delete('/storage/nao-e-um-id')
      .set('Cookie', cookies)

    expect(response.statusCode).toBe(422)
    expect(response.body.code).toBe('VALIDATION_ERROR')
  })

  it('answers 401 without a session', async () => {
    const response = await supertest(kernel.server).delete(
      '/storage/507f1f77bcf86cd799439011',
    )

    expect(response.statusCode).toBe(401)
  })
})

/**
 * Delete file in the API suite (STO-03): the response carries the date, the file
 * vanishes from the download and a second time is 404; a reference only in a table in the
 * trash does not block, and the PENDING one is deleted too.
 */
describe('E2E Storage Delete lifecycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await resetUploadSuite()
  })

  function remove(cookies: string[], id: string): supertest.Test {
    return supertest(kernel.server)
      .delete(`/storage/${id}`)
      .set('Cookie', cookies)
  }

  it('answers the date, vanishes from the download and the second time is 404', async () => {
    const { cookies } = await createAuthenticatedUser()
    const uploaded = await uploadFile(cookies, 'solto.txt')
    const id = String(uploaded.body._id)

    const removed = await remove(cookies, id)
    const download = await supertest(kernel.server)
      .get(`/files/${id}/download`)
      .set('Cookie', cookies)
    const again = await remove(cookies, id)
    const malformed = await remove(cookies, 'abc')

    expect(removed.statusCode).toBe(200)
    expect(removed.body.message).toBe('Arquivo deletado com sucesso')
    expect(Number.isNaN(Date.parse(removed.body.deletedAt))).toBe(false)
    expect(download.statusCode).toBe(404)
    expect(download.body.code).toBe('FILE_NOT_FOUND')
    expect(again.statusCode).toBe(404)
    expect(again.body.code).toBe('STORAGE_NOT_FOUND')
    expect(malformed.statusCode).toBe(422)
  })

  it('a reference only in a table in the trash does not block; PENDING is deleted', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Sto Lixo')
    await addField(cookies, table.slug, {
      name: 'Arquivo',
      type: 'FILE',
      multiple: true,
    })
    const uploaded = await uploadFile(cookies, 'lixo.txt')
    await addRow(cookies, table.slug, {
      nome: 'lixo',
      arquivo: [uploaded.body._id],
    })
    await supertest(kernel.server)
      .patch(`/tables/${table.slug}/archive`)
      .set('Cookie', cookies)
      .expect(200)
    const pending = await startUpload(cookies, {
      fileName: 'pendente.txt',
      mimeType: 'text/plain',
      size: 10,
    })

    const referenced = await remove(cookies, String(uploaded.body._id))
    const unfinished = await remove(cookies, String(pending.body.file._id))

    expect(referenced.statusCode).toBe(200)
    expect(unfinished.statusCode).toBe(200)
  })
})
