import { randomBytes } from 'node:crypto'

import { ListPartsCommand } from '@aws-sdk/client-s3'
import { STORAGE_STATUS } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import StoragePruneService from '#services/storage-prune/storage-prune.service'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  putToStorage,
  resetUploadSuite,
  S3_TEST_STORAGE,
  s3ObjectExists,
  s3TestClient,
  startUpload,
  useS3TestStorage,
} from '#tests/upload-fixtures'

const HOUR_MS = 60 * 60 * 1000

/** Backdates an upload record, as if its tab had been closed long ago. */
async function age(storageId: string, hours: number): Promise<void> {
  await stores.storages
    .collection()
    .updateOne(
      { _id: storageId },
      { $set: { createdAt: new Date(Date.now() - hours * HOUR_MS) } },
    )
}

/** Whether MinIO still holds the multipart upload open. */
async function multipartOpen(key: string, uploadId: string): Promise<boolean> {
  try {
    await s3TestClient().send(
      new ListPartsCommand({
        Bucket: S3_TEST_STORAGE.bucket,
        Key: key,
        UploadId: uploadId,
      }),
    )
    return true
  } catch {
    return false
  }
}

function prune(dryRun: boolean): ReturnType<StoragePruneService['prune']> {
  const service = getInstanceByToken<StoragePruneService>(StoragePruneService)
  return TenantScope.runInInstallationScope(() =>
    service.prune({ olderThanHours: 24, dryRun }),
  )
}

describe('storages:prune against the S3 test storage (backend.md §5.4)', () => {
  beforeEach(resetUploadSuite)

  it('aborts the abandoned multipart, deletes the stray object and the records', async () => {
    const { cookies } = await createAuthenticatedUser()
    await useS3TestStorage(cookies)

    // 9 MiB declared: two parts, so MinIO opens a multipart upload.
    const multipart = await startUpload(cookies, {
      fileName: 'big.pdf',
      mimeType: 'application/pdf',
      size: 9 * 1024 * 1024,
    })
    const { _id: multipartId, filename: multipartKey } = multipart.body.file
    const uploadId: string = multipart.body.uploadId
    expect(uploadId).toEqual(expect.any(String))

    // One PUT sent, never completed: the object sits in the bucket.
    const content = randomBytes(64)
    const single = await startUpload(cookies, {
      fileName: 'note.txt',
      mimeType: 'text/plain',
      size: content.length,
    })
    const sent = await putToStorage(
      single.body.parts[0].url,
      content,
      single.body.parts[0].headers,
    )
    expect(sent.status).toBe(200)

    // Fresh upload: someone is still sending it.
    const fresh = await startUpload(cookies, {
      fileName: 'fresh.txt',
      mimeType: 'text/plain',
      size: 64,
    })

    await age(multipartId, 25)
    await age(single.body.file._id, 30)
    await age(fresh.body.file._id, 1)

    const dry = await prune(true)
    expect(dry).toEqual({ found: 2, pruned: 0, failed: 0 })
    expect(await multipartOpen(multipartKey, uploadId)).toBe(true)
    expect(await stores.storages.collection().countDocuments()).toBe(3)

    const report = await prune(false)
    expect(report).toEqual({ found: 2, pruned: 2, failed: 0 })
    expect(await multipartOpen(multipartKey, uploadId)).toBe(false)
    expect(await s3ObjectExists(single.body.file.filename)).toBe(false)

    const left = await stores.storages.collection().find().toArray()
    expect(left.map((doc) => String(doc._id))).toEqual([
      String(fresh.body.file._id),
    ])
    expect(left[0]?.status).toBe(STORAGE_STATUS.PENDING)
  })

  it('never touches an uploaded file, however old', async () => {
    const done = await stores.storages.create({
      filename: 'old-done.txt',
      mimetype: 'text/plain',
      originalName: 'old-done.txt',
      size: 10,
      location: 'local',
      status: STORAGE_STATUS.UPLOADED,
    })
    await age(done._id, 24 * 365)

    expect(await prune(false)).toEqual({ found: 0, pruned: 0, failed: 0 })
    expect(await stores.storages.collection().countDocuments()).toBe(1)
  })
})
