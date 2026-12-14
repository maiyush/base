import {
  STORAGE_LOCATION,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { StorageCreateInput } from './storage.entity'
import { Storage } from './storage.entity'

function input(
  overrides: Partial<StorageCreateInput> = {},
): StorageCreateInput {
  return {
    id: 'storage-1',
    filename: 'acme/abc.pdf',
    mimetype: 'application/pdf',
    originalName: 'contrato.pdf',
    size: 100,
    location: STORAGE_LOCATION.LOCAL,
    partSize: 8,
    optimization: STORAGE_OPTIMIZATION.SKIPPED,
    owner: 'user-1',
    ...overrides,
  }
}

describe('Storage', () => {
  it('an opened upload is born PENDING with the multipart of the destination', () => {
    const storage = Storage.openUpload({ ...input(), uploadId: 'upload-1' })

    expect(storage.id).toBe('storage-1')
    expect(storage.snapshot()).toEqual({
      ...input(),
      status: STORAGE_STATUS.PENDING,
      uploadId: 'upload-1',
    })
  })

  it('a file the server wrote is born UPLOADED, with no multipart', () => {
    const storage = Storage.stored(input())

    expect(storage.snapshot()).toMatchObject({
      status: STORAGE_STATUS.UPLOADED,
      uploadId: null,
    })
  })

  it('complete promotes the open upload with the reported size', () => {
    const storage = Storage.openUpload({ ...input(), uploadId: 'upload-1' })

    const completed = storage.complete(42)

    if (completed.isLeft()) throw new Error(completed.value.code)
    expect(completed.value.snapshot()).toMatchObject({
      status: STORAGE_STATUS.UPLOADED,
      size: 42,
      uploadId: null,
    })
  })

  it('complete refuses a file that is no longer open', () => {
    const storage = Storage.stored(input())

    const completed = storage.complete(42)

    expect(completed.value).toEqual({ code: 'STORAGE_UPLOAD_NOT_PENDING' })
    expect(storage.snapshot().size).toBe(100)
  })

  it('complete refuses a failed upload', () => {
    const storage = Storage.restore({
      ...input(),
      status: STORAGE_STATUS.FAILED,
      uploadId: 'upload-1',
    })

    expect(storage.complete(42).isLeft()).toBe(true)
    expect(storage.snapshot().status).toBe(STORAGE_STATUS.FAILED)
  })

  it('awaits optimization only while the conversion is PENDING', () => {
    const pending = Storage.stored(
      input({ optimization: STORAGE_OPTIMIZATION.PENDING }),
    )
    const skipped = Storage.stored(input())

    expect(pending.awaitsOptimization()).toBe(true)
    expect(skipped.awaitsOptimization()).toBe(false)
  })

  it('restore keeps the stored state as it is', () => {
    const props = {
      ...input(),
      status: STORAGE_STATUS.PENDING,
      uploadId: 'upload-1',
    }

    expect(Storage.restore(props).snapshot()).toEqual(props)
  })
})

describe('Storage.admitExtension', () => {
  const accepted = new Set(['jpg', 'png', 'pdf'])

  it('takes an extension on the operator list', () => {
    expect(Storage.admitExtension('pdf', accepted).value).toBe('pdf')
  })

  it('takes anything when the list is empty', () => {
    expect(Storage.admitExtension('exe', new Set()).isRight()).toBe(true)
  })

  it('takes webp when the list accepts an image the platform converts', () => {
    expect(Storage.admitExtension('webp', accepted).isRight()).toBe(true)
    expect(
      Storage.admitExtension('webp', new Set(['pdf'])).value,
    ).toMatchObject({ code: 'STORAGE_EXTENSION_NOT_ALLOWED' })
  })

  it('refuses another extension, naming it and the list', () => {
    expect(Storage.admitExtension('svg', accepted).value).toEqual({
      code: 'STORAGE_EXTENSION_NOT_ALLOWED',
      extension: 'svg',
      accepted: ['jpg', 'png', 'pdf'],
    })
  })
})

describe('Storage.admitSize', () => {
  it('takes a size up to the cap', () => {
    expect(Storage.admitSize(10, 10).value).toBe(10)
  })

  it('refuses a size over the cap, with the cap', () => {
    expect(Storage.admitSize(11, 10).value).toEqual({
      code: 'STORAGE_TOO_LARGE',
      maxSize: 10,
    })
  })
})
