import { Readable } from 'node:stream'

import { STORAGE_LOCATION, STORAGE_OPTIMIZATION } from '@lowcodejs/shared'
import type { TStorageLocation, TStorageOptimization } from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'

import { Storage } from '#domain/storage/storage.entity'
import type { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { StorageContract } from '#services/storage/storage.contract'
import { StorageFake } from '#services/storage/storage.fake'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'

/** Ids as the validator lets them through (ObjectId hex). */
export const OWNER = '00000000000000000000aa01'
export const STRANGER = '00000000000000000000aa02'
export const ADMIN = '00000000000000000000aa03'

/** The size the destination reports when it closes a multipart. */
export const REPORTED_SIZE = 64

/** An upload of `OWNER` still open (`PENDING`), as `POST /files` opens it. */
export async function seedPending(
  storages: StorageMemoryRepository,
  overrides: {
    readonly owner?: string
    readonly size?: number
    readonly optimization?: TStorageOptimization
  } = {},
): Promise<Storage> {
  const id = storages.nextId()
  const storage = Storage.openUpload({
    id,
    filename: `acme/${id}.pdf`,
    mimetype: 'application/pdf',
    originalName: 'contrato.pdf',
    size: overrides.size ?? 100,
    location: STORAGE_LOCATION.LOCAL,
    uploadId: `upload-${id}`,
    partSize: null,
    optimization: overrides.optimization ?? STORAGE_OPTIMIZATION.SKIPPED,
    owner: overrides.owner ?? OWNER,
  })
  await storages.create(storage)
  return storage
}

/** A finished upload of `owner` on `location`; answers its id. */
export async function seedUploaded(
  storages: StorageMemoryRepository,
  owner: string = OWNER,
  location: TStorageLocation = STORAGE_LOCATION.LOCAL,
): Promise<string> {
  const id = storages.nextId()
  await storages.create(
    Storage.stored({
      id,
      filename: `acme/${id}.pdf`,
      mimetype: 'application/pdf',
      originalName: 'contrato.pdf',
      size: 100,
      location,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
      owner,
    }),
  )
  return id
}

/** The status the stored file has now, or `null` when it is gone. */
export async function statusOf(
  storages: StorageMemoryRepository,
  id: string,
): Promise<string | null> {
  const found = await storages.detail(id)
  if (!found) return null
  return found.status
}

/**
 * The bytes `REPORTED_SIZE` long of an open upload, sent to the destination as
 * its only part: what `complete` then closes.
 */
export async function receiveUpload(
  storage: StorageFake,
  pending: Storage,
): Promise<void> {
  const body = Buffer.alloc(REPORTED_SIZE, ' ')
  body.write('%PDF-1.7')
  await storage.receiveUploadPart({
    uploadId: pending.snapshot().uploadId ?? '',
    partNumber: 1,
    body: Readable.from([body]),
  })
}

/** The actor as the authority sees it: only `ADMIN` is privileged. */
export const people = {
  user: {
    findActiveView: async (id: string): Promise<{ _id: string }> => ({
      _id: id,
    }),
  },
  authority: {
    isPrivileged: async (user: { _id: string } | null): Promise<boolean> =>
      user?._id === ADMIN,
  },
}

/** The collaborators every file route shares, over the given doubles. */
export function storageMocks(input: {
  readonly storages: StorageMemoryRepository
  readonly storage?: StorageFake
}): ServiceMock[] {
  return [
    provide(StorageRepository, input.storages),
    provide(StorageContract, input.storage ?? new StorageFake()),
    provide(UserRepository, people.user),
    provide(UserGroupAuthorityService, people.authority),
  ]
}
