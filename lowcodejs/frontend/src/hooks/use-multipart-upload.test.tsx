// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  MultipartUploadOptions,
  UploadPhase,
} from '#/lib/upload-transport'
import { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import { useMultipartUpload, useStorageFiles } from './use-multipart-upload'

const transport = vi.hoisted(() => ({
  uploadFileMultipart: vi.fn(),
  abortFileMultipart: vi.fn(),
}))
const storageToFile = vi.hoisted(() => vi.fn())
const toastError = vi.hoisted(() => vi.fn())

vi.mock(
  '#/lib/upload-transport',
  async (importOriginal): Promise<Record<string, unknown>> => ({
    ...(await importOriginal<Record<string, unknown>>()),
    ...transport,
  }),
)
vi.mock('#/lib/storage-url', () => ({ storageToFile }))
vi.mock('sonner', async (importOriginal): Promise<object> => {
  const original = await importOriginal<{ toast: object }>()
  return { ...original, toast: { ...original.toast, error: toastError } }
})

// The mocked API answer goes through the `shared` schema: the test breaks when
// the contract changes (`tooling.md` §10.6).
const STORED = WorkspaceFileShowResponse.parse({
  _id: 'f1',
  createdAt: '2026-10-31T00:00:00.000Z',
  updatedAt: null,
  trashedAt: null,
  trashed: false,
  url: '/storage/f1.pdf',
  filename: 'f1.pdf',
  mimetype: 'application/pdf',
  size: 10,
  originalName: 'contrato.pdf',
})

const file = new File(['x'], 'contrato.pdf', { type: 'application/pdf' })

/** The options the hook handed the transport, and a way to finish the upload. */
function pendingUpload(): {
  readonly options: () => MultipartUploadOptions
  readonly finish: () => void
} {
  let resolve: (value: WorkspaceFileShowResponse) => void = () => undefined
  transport.uploadFileMultipart.mockImplementation(
    () =>
      new Promise<WorkspaceFileShowResponse>((done) => {
        resolve = done
      }),
  )
  return {
    options: (): MultipartUploadOptions => {
      const options: unknown = transport.uploadFileMultipart.mock.calls[0]?.[1]
      if (typeof options !== 'object' || options === null)
        throw new Error('upload not started')
      return Object.assign({ signal: new AbortController().signal }, options)
    },
    finish: (): void => resolve(STORED),
  }
}

function phaseOf(options: MultipartUploadOptions, phase: UploadPhase): void {
  options.onPhase?.(phase)
}

/**
 * The React shell of the chunked upload: what depends on the component life
 * cycle (`frontend.md` §11.1: the typecheck does not see a dropped call).
 */
describe('useMultipartUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('resolves with the stored file and reports progress as a percent', async () => {
    const upload = pendingUpload()
    const onProgress = vi.fn()
    const { result } = renderHook(() => useMultipartUpload())

    let stored: Promise<WorkspaceFileShowResponse> = Promise.resolve(STORED)
    act(() => {
      stored = result.current.upload({ file, onProgress })
    })
    upload.options().onProgress?.(5, 10)
    upload.options().onProgress?.(5, 0)
    upload.finish()

    await expect(stored).resolves.toEqual(STORED)
    expect(onProgress).toHaveBeenCalledTimes(1)
    expect(onProgress).toHaveBeenCalledWith(50)
  })

  it('cancel while the parts upload aborts the request and discards the multipart', () => {
    const upload = pendingUpload()
    const { result } = renderHook(() => useMultipartUpload())

    act(() => {
      void result.current.upload({ file, staticName: 'logo' }).catch(() => {})
    })
    phaseOf(upload.options(), 'uploading')
    act(() => result.current.cancel(file))

    expect(upload.options().signal?.aborted).toBe(true)
    expect(transport.abortFileMultipart).toHaveBeenCalledWith(
      file,
      undefined,
      'logo',
    )
  })

  it('cancel before the parts only aborts the request: the server undoes what it leaves', () => {
    const upload = pendingUpload()
    const { result } = renderHook(() => useMultipartUpload())

    act(() => {
      void result.current.upload({ file }).catch(() => {})
    })
    act(() => result.current.cancel(file))

    expect(upload.options().signal?.aborted).toBe(true)
    expect(transport.abortFileMultipart).not.toHaveBeenCalled()
  })

  it('unmounting gives up every upload in flight, at the destination too', () => {
    const upload = pendingUpload()
    const { result, unmount } = renderHook(() => useMultipartUpload())

    act(() => {
      void result.current.upload({ file }).catch(() => {})
    })
    phaseOf(upload.options(), 'uploading')
    unmount()

    expect(upload.options().signal?.aborted).toBe(true)
    expect(transport.abortFileMultipart).toHaveBeenCalledOnce()
  })

  it('a finished upload leaves nothing to cancel', async () => {
    const upload = pendingUpload()
    const { result } = renderHook(() => useMultipartUpload())

    let stored: Promise<WorkspaceFileShowResponse> = Promise.resolve(STORED)
    act(() => {
      stored = result.current.upload({ file })
    })
    phaseOf(upload.options(), 'uploading')
    upload.finish()
    await stored
    act(() => result.current.cancelAll())

    expect(transport.abortFileMultipart).not.toHaveBeenCalled()
  })
})

describe('useStorageFiles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('downloads the saved files once and hands them over', async () => {
    storageToFile.mockResolvedValue(file)
    const onLoad = vi.fn()
    const { result } = renderHook(() =>
      useStorageFiles([STORED], false, onLoad),
    )

    expect(result.current).toBe(true)
    await waitFor(() => expect(result.current).toBe(false))
    expect(onLoad).toHaveBeenCalledWith([file])
  })

  it('warns when a download fails', async () => {
    storageToFile.mockRejectedValue(new Error('offline'))
    const { result } = renderHook(() =>
      useStorageFiles([STORED], false, vi.fn()),
    )

    await waitFor(() => expect(result.current).toBe(false))
    expect(toastError).toHaveBeenCalledOnce()
  })

  it('does nothing when the form already has the files', () => {
    const onLoad = vi.fn()
    const { result } = renderHook(() => useStorageFiles([STORED], true, onLoad))

    expect(result.current).toBe(false)
    expect(storageToFile).not.toHaveBeenCalled()
  })
})
