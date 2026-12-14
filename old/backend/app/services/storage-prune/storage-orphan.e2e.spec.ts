import { FIELD_TYPE, STORAGE_LOCATION } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import StoragePruneService from '#services/storage-prune/storage-prune.service'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { fieldPayload, seedTable } from '#tests/table-seed-fixtures'

/**
 * A row purge deletes the row and leaves its file in the storage. The purge
 * stamps the file as orphan (`orphanedAt`); `storages:prune` deletes the object
 * only when no row cites it: a row or table clone copies the file id.
 */
async function seed(): Promise<{
  cookies: string[]
  slug: string
  fileId: string
}> {
  const { cookies, user } = await createAuthenticatedUser()
  const { table } = await seedTable({
    owner: user._id,
    fields: [
      fieldPayload({ name: 'Titulo', slug: 'titulo' }),
      fieldPayload({
        name: 'Anexos',
        slug: 'anexos',
        type: FIELD_TYPE.FILE,
        multiple: true,
      }),
    ],
    withTrash: true,
  })
  const file = await stores.storages.create({
    filename: 'doc.pdf',
    mimetype: 'application/pdf',
    originalName: 'doc.pdf',
    size: 10,
    location: STORAGE_LOCATION.LOCAL,
    owner: user._id,
  })
  return { cookies, slug: table.slug, fileId: String(file._id) }
}

async function addRowWith(
  cookies: string[],
  slug: string,
  fileId: string,
): Promise<string> {
  const created = await supertest(kernel.server)
    .post(`/tables/${slug}/rows`)
    .set('Cookie', cookies)
    .send({ titulo: 'Com anexo', anexos: [fileId] })
  expect(created.statusCode).toBe(201)
  return String(created.body._id)
}

async function trashAndPurge(
  cookies: string[],
  slug: string,
  id: string,
): Promise<void> {
  const trashed = await supertest(kernel.server)
    .patch(`/tables/${slug}/rows/bulk-archive`)
    .set('Cookie', cookies)
    .send({ ids: [id] })
  expect(trashed.statusCode).toBe(200)

  const purged = await supertest(kernel.server)
    .delete(`/tables/${slug}/rows/purge`)
    .set('Cookie', cookies)
  expect(purged.statusCode).toBe(200)
  expect(purged.body.deleted).toBe(1)
}

function pruneOrphans(): ReturnType<StoragePruneService['pruneOrphans']> {
  const service = getInstanceByToken<StoragePruneService>(StoragePruneService)
  // Grace of zero hours: the stamp left by the purge a moment ago is already due.
  return TenantScope.runInInstallationScope(() =>
    service.pruneOrphans({ olderThanHours: 0, dryRun: false }),
  )
}

async function orphanedAt(fileId: string): Promise<unknown> {
  const document = await stores.storages.collection().findOne({ _id: fileId })
  return document?.orphanedAt
}

describe('E2E row purge and the files it leaves behind', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.storages.collection().deleteMany({})
  })

  it('the purge stamps the file of the purged row as orphan, and keeps the record', async () => {
    const { cookies, slug, fileId } = await seed()
    const id = await addRowWith(cookies, slug, fileId)
    expect(await orphanedAt(fileId)).toBeNull()

    await trashAndPurge(cookies, slug, id)

    expect(await orphanedAt(fileId)).toBeInstanceOf(Date)
    expect(await stores.storages.collection().countDocuments()).toBe(1)
  })

  it('the prune deletes the orphan no row cites', async () => {
    const { cookies, slug, fileId } = await seed()
    const id = await addRowWith(cookies, slug, fileId)
    await trashAndPurge(cookies, slug, id)

    const report = await pruneOrphans()

    expect(report).toEqual({ found: 1, pruned: 1, failed: 0 })
    expect(await stores.storages.collection().countDocuments()).toBe(0)
  })

  it('the prune keeps the file a clone of the row still cites, and clears the stamp', async () => {
    const { cookies, slug, fileId } = await seed()
    const original = await addRowWith(cookies, slug, fileId)
    await addRowWith(cookies, slug, fileId)
    await trashAndPurge(cookies, slug, original)
    expect(await orphanedAt(fileId)).toBeInstanceOf(Date)

    const report = await pruneOrphans()

    expect(report).toEqual({ found: 1, pruned: 0, failed: 0 })
    expect(await stores.storages.collection().countDocuments()).toBe(1)
    expect(await orphanedAt(fileId)).toBeNull()
  })
})
