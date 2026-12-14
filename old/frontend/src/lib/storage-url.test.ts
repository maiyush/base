import { afterEach, describe, expect, it, vi } from 'vitest'

import type { WorkspaceFileShowResponse } from '@lowcodejs/shared'

import { storageToFile } from './storage-url'
import { makeStorage } from './test-factories'

/**
 * `storageToFile` rebuilds the attachment from the signed URL. `fetch` only
 * rejects without a response: a 403 from an expired URL became a file with the error
 * body, and the download went on after the screen unmounted.
 */

const storage: WorkspaceFileShowResponse = makeStorage({
  url: 'https://bucket.example/arquivo.pdf?sig=1',
  originalName: 'arquivo.pdf',
  mimetype: 'application/pdf',
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('storageToFile', () => {
  it('a storage error response throws, and does not become a file', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<Error>AccessDenied</Error>', { status: 403 }),
    )

    await expect(storageToFile(storage)).rejects.toThrow('403')
  })

  it('forwards the signal to fetch', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('conteudo', { status: 200 }))
    const controller = new AbortController()

    const file = await storageToFile(storage, controller.signal)

    expect(file.name).toBe('arquivo.pdf')
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
  })
})
